import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { manageToken, manageUrl, tokenHash } from '@/lib/booking/token';
import { reservationsFromAddress, siteUrl } from '@/lib/env';
import { mediaUrl } from '@/lib/public/data';
import { createAdminClient } from '@/lib/supabase/admin';
import { outboxEmailDataSchema } from './outbox-data';
import { buildOutboxEmail } from './outbox-email';
import { sendEmail } from './send';
import { fromHeader, senderName } from './sender';

export type DeliveryStats = { claimed: number; sent: number; failed: number; skipped: number };

type Deps = { admin?: SupabaseClient; send?: typeof sendEmail; now?: () => number };

/** El enlace del comensal, si la huella guardada es la de nuestro secreto (si cambió MANAGE_TOKEN_SECRET, sin enlace). */
function linkFor(reservationId: string, storedHash: string | null, slug: string, locale: string, site: string): string | null {
  if (!storedHash) return null;
  const token = manageToken(reservationId);
  if (tokenHash(token) !== storedHash) {
    console.warn('[email] el enlace de la reserva no coincide con MANAGE_TOKEN_SECRET: se envía sin enlace');
    return null;
  }
  return manageUrl(site, slug, token, locale);
}

/**
 * Vacía un lote de la cola: reclama filas, carga los datos actuales de cada una, pinta el email y lo envía con Resend
 * (clave de idempotencia = la fila). Lo que ya no toca se marca «skipped». Cada resultado (`finish_outbox`, `skip_outbox`) lleva el `attempts` que devolvió `claim_outbox`, para cerrar solo su reclamo. Nunca lanza: un fallo de una fila se anota
 * en esa fila. Logs sin datos personales (solo ids de la cola, tipo y códigos).
 */
export async function deliverOutbox(opts: { limit?: number } & Deps = {}): Promise<DeliveryStats> {
  const stats: DeliveryStats = { claimed: 0, sent: 0, failed: 0, skipped: 0 };
  const admin = opts.admin ?? createAdminClient();
  const send = opts.send ?? sendEmail;
  const now = opts.now ?? Date.now;
  const claimed = await admin.rpc('claim_outbox', { p_limit: opts.limit ?? 20 });
  if (claimed.error) {
    console.error('[email] no se pudo reclamar la cola', claimed.error.message);
    return stats;
  }
  const rows = (claimed.data ?? []) as { id: string; kind: string; attempts: number }[];
  stats.claimed = rows.length;
  for (const row of rows) {
    try {
      const { data, error } = await admin.rpc('outbox_email_data', { p_id: row.id });
      if (error) throw new Error(`outbox_email_data: ${error.message}`);
      const parsed = data === null ? null : outboxEmailDataSchema.parse(data);
      if (!parsed || parsed.skip || !parsed.to) {
        await admin.rpc('skip_outbox', { p_id: row.id, p_reason: parsed?.skip ?? 'MISSING', p_attempts: row.attempts });
        stats.skipped += 1;
        continue;
      }
      const site = siteUrl();
      const r = parsed.restaurant;
      const email = buildOutboxEmail(
        { ...parsed, to: parsed.to },
        {
          site,
          manageUrl: linkFor(parsed.reservation.id, parsed.reservation.manageTokenHash, r.slug, parsed.reservation.locale, site),
          mediaUrl,
          nowMs: now(),
        },
      );
      const result = await send({ ...email, from: fromHeader(senderName(r.name), reservationsFromAddress()), idempotencyKey: `outbox/${row.id}` });
      await admin.rpc('finish_outbox', {
        p_id: row.id,
        p_ok: result.ok,
        p_provider_id: result.ok ? (result.id ?? null) : null,
        p_error: result.ok ? null : result.error,
        p_attempts: row.attempts,
      });
      if (result.ok) stats.sent += 1;
      else {
        stats.failed += 1;
        console.error('[email] no se pudo enviar', { outbox: row.id, kind: row.kind, error: result.error });
      }
    } catch (e) {
      stats.failed += 1;
      console.error('[email] fallo preparando el envío', { outbox: row.id, kind: row.kind, error: e instanceof Error ? e.name : 'error' });
      await admin.rpc('finish_outbox', { p_id: row.id, p_ok: false, p_provider_id: null, p_error: 'INTERNAL', p_attempts: row.attempts });
    }
  }
  return stats;
}

/** Para la tarea horaria: lotes hasta vaciar la cola (o hasta maxBatches). */
export async function drainOutbox(opts: { batchSize?: number; maxBatches?: number } & Deps = {}): Promise<DeliveryStats> {
  const total: DeliveryStats = { claimed: 0, sent: 0, failed: 0, skipped: 0 };
  const batchSize = opts.batchSize ?? 20;
  for (let i = 0; i < (opts.maxBatches ?? 5); i++) {
    const s = await deliverOutbox({ ...opts, limit: batchSize });
    total.claimed += s.claimed;
    total.sent += s.sent;
    total.failed += s.failed;
    total.skipped += s.skipped;
    if (s.claimed < batchSize) break;
  }
  return total;
}
