import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SAMPLE_OUTBOX_DATA } from './fixtures';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/public/data', () => ({ mediaUrl: (p: string) => `https://cdn.test/${p}` }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));

const { deliverOutbox, drainOutbox } = await import('./deliver');
const { manageTokenWith, tokenHash } = await import('@/lib/booking/token');

const SECRET = 's'.repeat(32);
const RES_ID = SAMPLE_OUTBOX_DATA.reservation.id;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_x');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_x');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://mesa.test');
  vi.stubEnv('MANAGE_TOKEN_SECRET', SECRET);
  vi.stubEnv('RESERVATIONS_FROM_ADDRESS', 'reservas@fbytesolutions.com');
});

/** Cliente admin falso: claim_outbox devuelve `rows`; outbox_email_data, lo que diga `data` por id. */
function fakeAdmin(rows: { id: string; kind: string; attempts: number }[], data: Record<string, unknown>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (fn === 'claim_outbox') return { data: rows, error: null };
    if (fn === 'outbox_email_data') return { data: data[args.p_id as string] ?? null, error: null };
    return { data: null, error: null };
  });
  return { admin: { rpc } as unknown as SupabaseClient, calls };
}

const withHash = (hash: string | null) => ({ ...SAMPLE_OUTBOX_DATA, reservation: { ...SAMPLE_OUTBOX_DATA.reservation, manage_token_hash: hash } });

describe('deliverOutbox', () => {
  it('envía con el remitente del restaurante, la clave de idempotencia y el enlace del comensal; marca enviado', async () => {
    const token = manageTokenWith(SECRET, RES_ID);
    const { admin, calls } = fakeAdmin([{ id: 'o1', kind: 'customer_confirmed', attempts: 1 }], { o1: withHash(tokenHash(token)) });
    const send = vi.fn(async () => ({ ok: true as const, id: 'em_1' }));
    const stats = await deliverOutbox({ admin, send, now: () => Date.parse('2030-06-01T09:00:00Z') });
    expect(stats).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@example.com',
        from: '"La Taberna vía Mesa" <reservas@fbytesolutions.com>',
        idempotencyKey: 'outbox/o1',
        replyTo: 'hola@lataberna.es',
      }),
    );
    const attachments = (send.mock.calls[0] as unknown as [{ attachments: { content: string }[] }])[0].attachments;
    // Las líneas del .ics van plegadas a 75 octetos.
    expect(attachments[0].content.replace(/\r\n /g, '')).toContain(`https://mesa.test/la-taberna/reserva/${token}?lang=en`);
    expect(calls.at(-1)).toEqual({ fn: 'finish_outbox', args: { p_id: 'o1', p_ok: true, p_provider_id: 'em_1', p_error: null, p_attempts: 1 } });
  });

  it('si la huella no es la de este secreto, va sin enlace (y lo avisa en el log)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { admin } = fakeAdmin([{ id: 'o1', kind: 'customer_confirmed', attempts: 1 }], { o1: withHash('b'.repeat(64)) });
    const send = vi.fn(async () => ({ ok: true as const }));
    await deliverOutbox({ admin, send });
    const attachments = (send.mock.calls[0] as unknown as [{ attachments: { content: string }[] }])[0].attachments;
    expect(attachments[0].content.replace(/\r\n /g, '')).not.toContain('/reserva/');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('lo que ya no toca se descarta con su motivo; un fallo se anota con el código, sin datos personales en el log', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin(
      [
        { id: 'skip', kind: 'customer_reminder', attempts: 1 },
        { id: 'gone', kind: 'customer_confirmed', attempts: 1 },
        { id: 'fail', kind: 'customer_confirmed', attempts: 2 },
      ],
      { skip: { ...SAMPLE_OUTBOX_DATA, skip: 'NOT_CONFIRMED', to: 'ana@example.com' }, fail: withHash(null) },
    );
    const send = vi.fn(async () => ({ ok: false as const, error: 'validation_error' }));
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 3, sent: 0, failed: 1, skipped: 2 });
    expect(calls).toContainEqual({ fn: 'skip_outbox', args: { p_id: 'skip', p_reason: 'NOT_CONFIRMED', p_attempts: 1 } });
    expect(calls).toContainEqual({ fn: 'skip_outbox', args: { p_id: 'gone', p_reason: 'MISSING', p_attempts: 1 } });
    expect(calls).toContainEqual({ fn: 'finish_outbox', args: { p_id: 'fail', p_ok: false, p_provider_id: null, p_error: 'validation_error', p_attempts: 2 } });
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/ana@example\.com|Ana García|612345678/);
    error.mockRestore();
  });

  it('datos con forma inesperada: se anota INTERNAL y sigue con las demás', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin([{ id: 'bad', kind: 'customer_confirmed', attempts: 1 }, { id: 'ok', kind: 'customer_confirmed', attempts: 1 }], { bad: { kind: 'x' }, ok: withHash(null) });
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await deliverOutbox({ admin, send })).toMatchObject({ sent: 1, failed: 1 });
    expect(calls).toContainEqual({ fn: 'finish_outbox', args: { p_id: 'bad', p_ok: false, p_provider_id: null, p_error: 'INTERNAL', p_attempts: 1 } });
    error.mockRestore();
  });

  it('drainOutbox repite lotes mientras vengan llenos', async () => {
    const rpc = vi.fn(async (fn: string): Promise<{ data: unknown; error: null }> => (fn === 'claim_outbox' ? { data: [], error: null } : { data: null, error: null }));
    rpc.mockResolvedValueOnce({ data: [{ id: 'a', kind: 'customer_confirmed', attempts: 1 }], error: null });
    const admin = { rpc } as unknown as SupabaseClient;
    const stats = await drainOutbox({ admin, batchSize: 1, maxBatches: 5, send: vi.fn(async () => ({ ok: true as const })) });
    expect(stats.claimed).toBe(1);
    expect(rpc.mock.calls.filter(([fn]) => fn === 'claim_outbox')).toHaveLength(2);
  });
});
