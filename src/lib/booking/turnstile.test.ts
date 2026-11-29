import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { verifyTurnstile } = await import('./turnstile');

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('verifyTurnstile', () => {
  it('manda el secreto, el token y la IP a siteverify y acepta success: true', async () => {
    const fetchImpl = reply({ success: true });
    expect(await verifyTurnstile('tok', '203.0.113.7', { secret: 'sec', fetchImpl })).toBe('ok');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({ secret: 'sec', response: 'tok', remoteip: '203.0.113.7' });
  });

  it('success: false, error HTTP o fallo de red: fallido (y el log no lleva IP ni token)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await verifyTurnstile('tok', null, { secret: 'sec', fetchImpl: reply({ success: false, 'error-codes': ['invalid-input-response'] }) })).toBe('failed');
    expect(await verifyTurnstile('tok', '203.0.113.7', { secret: 'sec', fetchImpl: reply({}, 500) })).toBe('failed');
    const broken = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await verifyTurnstile('tok', '203.0.113.7', { secret: 'sec', fetchImpl: broken })).toBe('failed');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/203\.0\.113\.7|tok/);
    log.mockRestore();
  });

  it('sin secreto no se deja pasar; sin token no se llama', async () => {
    const fetchImpl = reply({ success: true });
    expect(await verifyTurnstile('tok', null, { secret: null, fetchImpl })).toBe('not_configured');
    expect(await verifyTurnstile('', null, { secret: 'sec', fetchImpl })).toBe('failed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
