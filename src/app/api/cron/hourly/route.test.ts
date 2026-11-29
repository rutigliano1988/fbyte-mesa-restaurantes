import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const drainOutbox = vi.fn(async () => ({ claimed: 2, sent: 2, failed: 0, skipped: 0 }));
vi.mock('@/lib/email/deliver', () => ({ drainOutbox }));

const { POST } = await import('./route');
const { bearerMatches } = await import('@/lib/email/cron-auth');

const SECRET = 'c'.repeat(40);
const post = (authorization?: string) =>
  POST(new Request('https://mesa.test/api/cron/hourly', { method: 'POST', headers: authorization ? { authorization } : {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  drainOutbox.mockClear();
});

describe('/api/cron/hourly', () => {
  it('con la clave correcta vacía la cola y devuelve el resumen', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ claimed: 2, sent: 2, failed: 0, skipped: 0 });
    expect(drainOutbox).toHaveBeenCalledOnce();
  });

  it('sin clave o con otra: 401 y no hace nada', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    expect((await post()).status).toBe(401);
    expect((await post(`Bearer ${'x'.repeat(40)}`)).status).toBe(401);
    expect((await post(SECRET)).status).toBe(401);
    expect(drainOutbox).not.toHaveBeenCalled();
  });

  it('sin CRON_SECRET en el servidor: 503', async () => {
    vi.stubEnv('CRON_SECRET', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await post(`Bearer ${SECRET}`)).status).toBe(503);
    expect(drainOutbox).not.toHaveBeenCalled();
  });

  it('la comparación no depende de la longitud', () => {
    expect(bearerMatches(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(bearerMatches('Bearer corto', SECRET)).toBe(false);
    expect(bearerMatches(null, SECRET)).toBe(false);
  });
});
