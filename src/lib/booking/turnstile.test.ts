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

  it('remoteip solo si es una IP válida: nunca «unknown»', async () => {
    const fetchImpl = reply({ success: true });
    await verifyTurnstile('tok', 'unknown', { secret: 'sec', fetchImpl });
    await verifyTurnstile('tok', '2001:db8::1', { secret: 'sec', fetchImpl });
    const bodies = fetchImpl.mock.calls.map((c) => Object.fromEntries((c as unknown as [string, RequestInit])[1].body as URLSearchParams));
    expect(bodies[0]).toEqual({ secret: 'sec', response: 'tok' });
    expect(bodies[1].remoteip).toBe('2001:db8::1');
  });

  it('corte por tiempo, token demasiado largo y 200 que no es JSON: fallido', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const name of ['AbortError', 'TimeoutError']) {
      const slow = vi.fn(async () => {
        throw new DOMException('cortado', name);
      });
      expect(await verifyTurnstile('tok', null, { secret: 'sec', fetchImpl: slow })).toBe('failed');
    }
    const fetchImpl = reply({ success: true });
    expect(await verifyTurnstile('a'.repeat(2049), null, { secret: 'sec', fetchImpl })).toBe('failed');
    expect(fetchImpl).not.toHaveBeenCalled();
    const html = vi.fn(async () => new Response('<html>no</html>', { status: 200 }));
    expect(await verifyTurnstile('tok', null, { secret: 'sec', fetchImpl: html })).toBe('failed');
    log.mockRestore();
  });

  it('sin secreto no se deja pasar; sin token no se llama', async () => {
    const fetchImpl = reply({ success: true });
    expect(await verifyTurnstile('tok', null, { secret: null, fetchImpl })).toBe('not_configured');
    expect(await verifyTurnstile('', null, { secret: 'sec', fetchImpl })).toBe('failed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
