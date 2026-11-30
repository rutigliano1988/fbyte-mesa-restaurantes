import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SAMPLE_OUTBOX_DATA } from './fixtures';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/public/data', () => ({ mediaUrl: (p: string) => `https://cdn.test/${p}` }));
const createAdmin = vi.fn((): unknown => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => createAdmin() }));

const { deliverOutbox, drainOutbox } = await import('./deliver');
const { manageTokenWith, tokenHash } = await import('@/lib/booking/token');

const SECRET = 's'.repeat(32);
const RES_ID = SAMPLE_OUTBOX_DATA.reservation.id;
const CREATED = '2030-06-01T08:30:00.000Z';
type Row = { id: string; kind: string; attempts: number; created_at: string };
const row = (id: string, kind = 'customer_confirmed', attempts = 1): Row => ({ id, kind, attempts, created_at: CREATED });

beforeEach(() => {
  createAdmin.mockReset();
  createAdmin.mockReturnValue({});
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_x');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_x');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://mesa.test');
  vi.stubEnv('MANAGE_TOKEN_SECRET', SECRET);
  vi.stubEnv('RESERVATIONS_FROM_ADDRESS', 'reservas@fbytesolutions.com');
});

/** Cliente admin falso: claim_outbox devuelve `rows`; outbox_email_data, lo que diga `data` por id. */
function fakeAdmin(rows: Row[], data: Record<string, unknown>, failing: string[] = []) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    if (fn === 'claim_outbox') return { data: rows, error: null };
    if (fn === 'outbox_email_data') return { data: data[args.p_id as string] ?? null, error: null };
    if (failing.includes(fn)) return { data: null, error: { code: '57014', message: 'canceling statement for ana@example.com' } };
    return { data: null, error: null };
  });
  return { admin: { rpc } as unknown as SupabaseClient, calls };
}

const withHash = (hash: string | null) => ({ ...SAMPLE_OUTBOX_DATA, reservation: { ...SAMPLE_OUTBOX_DATA.reservation, manage_token_hash: hash } });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('deliverOutbox', () => {
  it('envía con el remitente del restaurante, la clave de idempotencia y el enlace del comensal; marca enviado', async () => {
    const token = manageTokenWith(SECRET, RES_ID);
    const { admin, calls } = fakeAdmin([row('o1', 'customer_confirmed', 1)], { o1: withHash(tokenHash(token)) });
    const send = vi.fn(async () => ({ ok: true as const, id: 'em_1' }));
    const stats = await deliverOutbox({ admin, send });
    expect(stats).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@example.com',
        from: '"La Taberna vía Mesa" <reservas@fbytesolutions.com>',
        idempotencyKey: 'outbox/o1',
        replyTo: 'hola@lataberna.es',
      }),
    );
    const attachments = (send.mock.calls[0] as unknown as [{ attachments: { content: Buffer }[] }])[0].attachments;
    // Las líneas del .ics van plegadas a 75 octetos.
    expect(attachments[0].content.toString('utf8').replace(/\r\n /g, '')).toContain(`https://mesa.test/la-taberna/reserva/${token}?lang=en`);
    expect(calls.at(-1)).toEqual({ fn: 'finish_outbox', args: { p_id: 'o1', p_ok: true, p_provider_id: 'em_1', p_error: null, p_attempts: 1 } });
  });

  it('si la huella no es la de este secreto, va sin enlace (y lo avisa en el log)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { admin } = fakeAdmin([row('o1', 'customer_confirmed', 1)], { o1: withHash('b'.repeat(64)) });
    const send = vi.fn(async () => ({ ok: true as const }));
    await deliverOutbox({ admin, send });
    const attachments = (send.mock.calls[0] as unknown as [{ attachments: { content: Buffer }[] }])[0].attachments;
    expect(attachments[0].content.toString('utf8').replace(/\r\n /g, '')).not.toContain('/reserva/');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('lo que ya no toca se descarta con su motivo; un fallo se anota con el código, sin datos personales en el log', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin(
      [
        row('skip', 'customer_reminder', 1),
        row('gone', 'customer_confirmed', 1),
        row('fail', 'customer_confirmed', 2),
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
    const { admin, calls } = fakeAdmin([row('bad', 'customer_confirmed', 1), row('ok', 'customer_confirmed', 1)], { bad: { kind: 'x' }, ok: withHash(null) });
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await deliverOutbox({ admin, send })).toMatchObject({ sent: 1, failed: 1 });
    expect(calls).toContainEqual({ fn: 'finish_outbox', args: { p_id: 'bad', p_ok: false, p_provider_id: null, p_error: 'INTERNAL', p_attempts: 1 } });
    error.mockRestore();
  });

  it('drainOutbox repite lotes mientras vengan llenos', async () => {
    const rpc = vi.fn(async (fn: string): Promise<{ data: unknown; error: null }> => (fn === 'claim_outbox' ? { data: [], error: null } : { data: null, error: null }));
    rpc.mockResolvedValueOnce({ data: [row('a', 'customer_confirmed', 1)], error: null });
    const admin = { rpc } as unknown as SupabaseClient;
    const stats = await drainOutbox({ admin, batchSize: 1, maxBatches: 5, send: vi.fn(async () => ({ ok: true as const })) });
    expect(stats.claimed).toBe(1);
    expect(rpc.mock.calls.filter(([fn]) => fn === 'claim_outbox')).toHaveLength(2);
  });

  it('el DTSTAMP del .ics sale del created_at de la fila: un reintento lleva el mismo contenido byte a byte', async () => {
    const token = manageTokenWith(SECRET, RES_ID);
    const contents: string[] = [];
    for (const at of ['2030-06-01T09:00:00Z', '2030-06-02T17:45:10Z']) {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.parse(at));
      const { admin } = fakeAdmin([row('o1')], { o1: withHash(tokenHash(token)) });
      const send = vi.fn(async () => ({ ok: true as const }));
      await deliverOutbox({ admin, send });
      vi.useRealTimers();
      contents.push((send.mock.calls[0] as unknown as [{ attachments: { content: Buffer }[] }])[0].attachments[0].content.toString('utf8'));
    }
    expect(contents[1]).toBe(contents[0]);
    expect(contents[0]).toContain('DTSTAMP:20300601T083000Z');
  });

  it('«ya enviado» (clave repetida): la fila se cierra como enviada, sin id de proveedor, no como fallo', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin([row('o1')], { o1: withHash(null) });
    const send = vi.fn(async () => ({ ok: true as const, duplicate: true as const }));
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(calls.at(-1)).toEqual({ fn: 'finish_outbox', args: { p_id: 'o1', p_ok: true, p_provider_id: null, p_error: null, p_attempts: 1 } });
    expect(warn).toHaveBeenCalledWith('[email] el email ya estaba enviado', { outbox: 'o1', error: 'DUPLICATE' });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('ana@example.com');
  });

  it('RATE_LIMIT y CONCURRENT se anotan como fallo (se reintentan) con su código', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const code of ['RATE_LIMIT', 'CONCURRENT']) {
      const { admin, calls } = fakeAdmin([row('o1')], { o1: withHash(null) });
      const stats = await deliverOutbox({ admin, send: vi.fn(async () => ({ ok: false as const, error: code })) });
      expect(stats.failed).toBe(1);
      expect(calls.at(-1)?.args).toMatchObject({ p_ok: false, p_error: code });
    }
  });

  it('si skip_outbox o finish_outbox devuelven error, se registra el id de la cola y el código, nada más', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin } = fakeAdmin(
      [row('s'), row('f')],
      { s: { ...SAMPLE_OUTBOX_DATA, skip: 'NOT_CONFIRMED' }, f: withHash(null) },
      ['skip_outbox', 'finish_outbox'],
    );
    await deliverOutbox({ admin, send: vi.fn(async () => ({ ok: true as const })) });
    const logged = JSON.stringify(error.mock.calls);
    expect(logged).toContain('"s"');
    expect(logged).toContain('"f"');
    expect(logged).toContain('57014');
    expect(logged).not.toMatch(/ana@example\.com|canceling statement/);
  });

  it('si no se puede crear el cliente de administración, ni deliverOutbox ni drainOutbox lanzan', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    createAdmin.mockImplementation(() => {
      throw new Error('Falta SUPABASE_SECRET_KEY');
    });
    expect(await deliverOutbox()).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(await drainOutbox()).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(error).toHaveBeenCalled();
  });

  it('sin remitente válido (CONFIG): no se reclama nada, así que no se gastan intentos', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('RESERVATIONS_FROM_ADDRESS', 'no-es-un-email');
    const { admin, calls } = fakeAdmin([row('o1')], { o1: withHash(null) });
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(calls).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).toContain('CONFIG');
  });

  it('sin MANAGE_TOKEN_SECRET válido (CONFIG): no se reclama nada, así que toda fila reclamada acaba cerrada', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('MANAGE_TOKEN_SECRET', 'corto');
    const { admin, calls } = fakeAdmin([row('o1'), row('o2')], { o1: withHash('a'.repeat(64)), o2: withHash(null) });
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(calls).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).toContain('CONFIG');
  });

  it('con el envío por defecto y sin RESEND_API_KEY en producción (CONFIG): no se reclama nada', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('RESEND_API_KEY', '');
    const { admin, calls } = fakeAdmin([row('o1')], { o1: withHash(null) });
    expect(await deliverOutbox({ admin })).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(calls).toEqual([]);
    expect(JSON.stringify(error.mock.calls)).toContain('CONFIG');
    // Con un send propio (pruebas) no hace falta la clave.
    const send = vi.fn(async () => ({ ok: true as const }));
    expect((await deliverOutbox({ admin, send })).sent).toBe(1);
  });

  it('en una preview de Vercel sin RESEND_API_KEY tampoco se reclama nada (CONFIG): no se finge el envío', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('RESEND_API_KEY', '');
    const { admin, calls } = fakeAdmin([row('o1')], { o1: withHash(null) });
    expect(await deliverOutbox({ admin })).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(calls).toEqual([]);
    expect(JSON.stringify(error.mock.calls)).toContain('CONFIG');
  });

  it('un aviso al restaurante: sin .ics, con el contacto de la reserva de reply-to y sin enlace del comensal', async () => {
    const data = {
      ...SAMPLE_OUTBOX_DATA,
      kind: 'restaurant_new',
      to: 'hola@lataberna.es',
      reservation: { ...SAMPLE_OUTBOX_DATA.reservation, contact_email: 'ana.reserva@example.com' },
    };
    const { admin, calls } = fakeAdmin([row('r1', 'restaurant_new')], { r1: data });
    const send = vi.fn(async () => ({ ok: true as const, id: 'em_9' }));
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: 0 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'hola@lataberna.es',
        from: '"La Taberna vía Mesa" <reservas@fbytesolutions.com>',
        idempotencyKey: 'outbox/r1',
        replyTo: 'ana.reserva@example.com',
        subject: expect.stringContaining('Nueva reserva online'),
      }),
    );
    expect((send.mock.calls[0] as unknown as [{ attachments?: unknown }])[0].attachments).toBeUndefined();
    expect(calls.at(-1)?.args).toMatchObject({ p_id: 'r1', p_ok: true, p_provider_id: 'em_9' });
  });

  it('un send que lanza: la fila se anota INTERNAL, el log no lleva datos personales y sigue con las demás', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin([row('boom'), row('ok')], { boom: withHash(null), ok: withHash(null) });
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('fallo con ana@example.com'))
      .mockResolvedValueOnce({ ok: true });
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 2, sent: 1, failed: 1, skipped: 0 });
    expect(calls).toContainEqual({ fn: 'finish_outbox', args: { p_id: 'boom', p_ok: false, p_provider_id: null, p_error: 'INTERNAL', p_attempts: 1 } });
    expect(JSON.stringify(error.mock.calls)).not.toContain('ana@example.com');
  });

  it('si hay motivo para no enviar, no se valida el resto de los datos', async () => {
    const { admin, calls } = fakeAdmin([row('s')], { s: { kind: 'x', to: 'ana@example.com', skip: 'NOT_ACTIVE' } });
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await deliverOutbox({ admin, send })).toEqual({ claimed: 1, sent: 0, failed: 0, skipped: 1 });
    expect(calls).toContainEqual({ fn: 'skip_outbox', args: { p_id: 's', p_reason: 'NOT_ACTIVE', p_attempts: 1 } });
    expect(send).not.toHaveBeenCalled();
  });
});
