import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { manageToken, manageUrl, tokenHash } from '@/lib/booking/token';
import { emailConfigured, isRealDeploy, manageTokenSecret, reservationsFromAddress, siteUrl } from '@/lib/env';
import { mediaUrl } from '@/lib/public/data';
import { createAdminClient } from '@/lib/supabase/admin';
import { outboxEmailDataSchema } from './outbox-data';
import { buildOutboxEmail } from './outbox-email';
import { isCustomerKind, type EmailKind } from './outbox-rules';
import { sendEmail } from './send';
import { fromHeader, senderName } from './sender';

export type DeliveryStats = { claimed: number; sent: number; failed: number; skipped: number };

type Deps = { admin?: SupabaseClient; send?: typeof sendEmail };
type ClaimedRow = { id: string; kind: string; attempts: number; created_at: string };

/** Lo mínimo de outbox_email_data para decidir si se envía; el resto se valida solo si hay que pintar el email. */
const headSchema = z.object({ to: z.string().nullable(), skip: z.string().nullable() });

const ZERO = (): DeliveryStats => ({ claimed: 0, sent: 0, failed: 0, skipped: 0 });

/** El enlace del comensal, si la huella guardada es la de nuestro secreto (si cambió MANAGE_TOKEN_SECRET, sin enlace). El secreto ya se comprobó antes de reclamar. */
function linkFor(reservationId: string, storedHash: string | null, slug: string, locale: string, site: string): string | null {
  if (!storedHash) return null;
  const token = manageToken(reservationId);
  if (tokenHash(token) !== storedHash) {
    console.warn('[email] el enlace de la reserva no coincide con MANAGE_TOKEN_SECRET: se envía sin enlace');
    return null;
  }
  return manageUrl(site, slug, token, locale);
}

/** Cierra una fila con skip_outbox o finish_outbox; si la BD devuelve error, lo anota (id de la cola y código) y sigue. */
async function close(admin: SupabaseClient, fn: 'skip_outbox' | 'finish_outbox', outbox: string, args: Record<string, unknown>): Promise<void> {
  try {
    const { error } = await admin.rpc(fn, args);
    if (error) console.error('[email] no se pudo cerrar la fila', { outbox, fn, error: error.code || 'RPC' });
  } catch {
    console.error('[email] no se pudo cerrar la fila', { outbox, fn, error: 'RPC' });
  }
}

/**
 * Vacía un lote de la cola: reclama filas, carga los datos actuales de cada una, pinta el email y lo envía con Resend
 * (clave de idempotencia = la fila). Lo que ya no toca se marca «skipped». Cada resultado (`finish_outbox`,
 * `skip_outbox`) lleva el `attempts` que devolvió `claim_outbox`, para cerrar solo su reclamo.
 *
 * Determinista por fila: el DTSTAMP del .ics es el `created_at` de la fila, así que un reintento con la misma clave
 * lleva el mismo contenido. Un «ya enviado» de Resend (`duplicate`) cierra la fila como enviada, sin id de proveedor.
 * Sin configuración (remitente, URL del sitio, MANAGE_TOKEN_SECRET o, con el envío por defecto, RESEND_API_KEY en
 * Vercel, production o preview) no se reclama nada (CONFIG): toda fila reclamada acaba en finish_outbox o skip_outbox.
 *
 * Nunca lanza: un fallo de una fila se anota en esa fila. Logs sin datos personales (solo ids de la cola, tipo y códigos).
 */
export async function deliverOutbox(opts: { limit?: number } & Deps = {}): Promise<DeliveryStats> {
  const stats = ZERO();
  let admin: SupabaseClient;
  let from: string;
  let site: string;
  try {
    admin = opts.admin ?? createAdminClient();
  } catch {
    console.error('[email] no se pudo crear el cliente de administración', { error: 'ADMIN' });
    return stats;
  }
  try {
    from = reservationsFromAddress();
    site = siteUrl();
    manageTokenSecret();
    // Con el envío por defecto, sin clave de Resend en un despliegue (también las previews) no se enviaría nada: no se reclama.
    if (!opts.send && !emailConfigured() && isRealDeploy()) throw new Error('EMAIL_NOT_CONFIGURED');
  } catch {
    console.error('[email] falta configuración para enviar', { error: 'CONFIG' });
    return stats;
  }
  const send = opts.send ?? sendEmail;
  const claimed = await admin.rpc('claim_outbox', { p_limit: opts.limit ?? 20 });
  if (claimed.error) {
    console.error('[email] no se pudo reclamar la cola', { error: claimed.error.code || 'RPC' });
    return stats;
  }
  const rows = (claimed.data ?? []) as ClaimedRow[];
  stats.claimed = rows.length;
  for (const row of rows) {
    try {
      const { data, error } = await admin.rpc('outbox_email_data', { p_id: row.id });
      if (error) throw new Error('outbox_email_data');
      const head = data === null ? null : headSchema.parse(data);
      if (!head || head.skip || !head.to) {
        await close(admin, 'skip_outbox', row.id, { p_id: row.id, p_reason: head?.skip ?? (head ? 'NO_RECIPIENT' : 'MISSING'), p_attempts: row.attempts });
        stats.skipped += 1;
        continue;
      }
      const parsed = outboxEmailDataSchema.parse(data);
      const createdMs = Date.parse(row.created_at);
      if (Number.isNaN(createdMs)) throw new Error('created_at');
      const link = isCustomerKind(parsed.kind as EmailKind)
        ? linkFor(parsed.reservation.id, parsed.reservation.manageTokenHash, parsed.restaurant.slug, parsed.reservation.locale, site)
        : null;
      const email = buildOutboxEmail({ ...parsed, to: head.to }, { site, manageUrl: link, mediaUrl, nowMs: createdMs });
      const result = await send({ ...email, from: fromHeader(senderName(parsed.restaurant.name), from), idempotencyKey: `outbox/${row.id}` });
      await close(admin, 'finish_outbox', row.id, {
        p_id: row.id,
        p_ok: result.ok,
        p_provider_id: result.ok ? (result.id ?? null) : null,
        p_error: result.ok ? null : result.error,
        p_attempts: row.attempts,
      });
      if (result.ok) {
        stats.sent += 1;
        if (result.duplicate) console.warn('[email] el email ya estaba enviado', { outbox: row.id, error: 'DUPLICATE' });
      } else {
        stats.failed += 1;
        console.error('[email] no se pudo enviar', { outbox: row.id, kind: row.kind, error: result.error });
      }
    } catch (e) {
      stats.failed += 1;
      console.error('[email] fallo preparando el envío', { outbox: row.id, kind: row.kind, error: e instanceof Error ? e.name : 'error' });
      await close(admin, 'finish_outbox', row.id, { p_id: row.id, p_ok: false, p_provider_id: null, p_error: 'INTERNAL', p_attempts: row.attempts });
    }
  }
  return stats;
}

/** Para la tarea horaria: lotes hasta vaciar la cola (o hasta maxBatches). Nunca lanza. */
export async function drainOutbox(opts: { batchSize?: number; maxBatches?: number } & Deps = {}): Promise<DeliveryStats> {
  const total = ZERO();
  let admin: SupabaseClient;
  try {
    admin = opts.admin ?? createAdminClient();
  } catch {
    console.error('[email] no se pudo crear el cliente de administración', { error: 'ADMIN' });
    return total;
  }
  const batchSize = opts.batchSize ?? 20;
  for (let i = 0; i < (opts.maxBatches ?? 5); i++) {
    const s = await deliverOutbox({ ...opts, admin, limit: batchSize });
    total.claimed += s.claimed;
    total.sent += s.sent;
    total.failed += s.failed;
    total.skipped += s.skipped;
    // Lote a medias (se cortó por falta de configuración) o no lleno: no insistir.
    if (s.claimed < batchSize || s.sent + s.failed + s.skipped < s.claimed) break;
  }
  return total;
}
