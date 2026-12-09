import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));

const { clientIpFrom, rateLimitKeys, rateLimitSubject, withinMenuViewLimit, withinRateLimit } = await import('./rate-limit');

beforeEach(() => vi.stubEnv('MANAGE_TOKEN_SECRET', 's'.repeat(32)));
afterEach(() => vi.unstubAllEnvs());

describe('límite de intentos', () => {
  it('claves por acción, restaurante y huella, con los límites de cada ventana', () => {
    expect(rateLimitKeys('book', 'la-taberna', 'abc')).toEqual([
      { key: 'book10m:la-taberna:abc', max: 5, windowSeconds: 600 },
      { key: 'bookday:la-taberna:abc', max: 20, windowSeconds: 86_400 },
    ]);
    expect(rateLimitKeys('token', 'la-taberna', 'abc')).toEqual([{ key: 'token:la-taberna:abc', max: 30, windowSeconds: 600 }]);
  });

  it('IP: la primera de x-forwarded-for, si no x-real-ip, si no «unknown»', () => {
    expect(clientIpFrom(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(clientIpFrom(new Headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
    expect(clientIpFrom(new Headers())).toBe('unknown');
  });

  it('sujeto del límite: IPv4 igual, IPv6 por su /64, IPv4 mapeada como IPv4', () => {
    expect(rateLimitSubject('203.0.113.7')).toBe('203.0.113.7');
    expect(rateLimitSubject('unknown')).toBe('unknown');
    expect(rateLimitSubject('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(rateLimitSubject('::ffff:102:304')).toBe('1.2.3.4');
    expect(rateLimitSubject('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:0db8:0001:0002::/64');
    expect(rateLimitSubject('2001:DB8:1:2::9')).toBe('2001:0db8:0001:0002::/64');
    expect(rateLimitSubject('2001:db8:1:3::9')).not.toBe(rateLimitSubject('2001:db8:1:2::9'));
    expect(rateLimitSubject('2001:db8::1')).toBe('2001:0db8:0000:0000::/64');
    expect(rateLimitSubject('::1')).toBe('0000:0000:0000:0000::/64');
    expect(rateLimitSubject('fe80::1%eth0')).toBe('fe80:0000:0000:0000::/64');
  });

  it('pasa si todos los límites dicen que sí; la IP no llega nunca a la BD', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    expect(await withinRateLimit({ rpc } as unknown as SupabaseClient, 'book', 'la-taberna', '203.0.113.7')).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('203.0.113.7');
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null });
    expect(await withinRateLimit({ rpc } as unknown as SupabaseClient, 'book', 'la-taberna', '203.0.113.7')).toBe(false);
  });

  it('si la BD falla, deja pasar y lo registra', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = vi.fn(async () => ({ data: null, error: { code: '57P01', message: 'caída con la-taberna' } }));
    expect(await withinRateLimit({ rpc } as unknown as SupabaseClient, 'token', 'la-taberna', '203.0.113.7')).toBe(true);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).toContain('57P01');
    expect(JSON.stringify(log.mock.calls)).not.toContain('caída');
    log.mockRestore();
  });
});

describe('límite de visitas a la carta', () => {
  it('dos claves: por restaurante, carta y huella (30 cada hora) y otra solo por huella (300 cada hora); la IP no llega a la BD', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const menu = '11111111-1111-4111-8111-111111111111';
    expect(await withinMenuViewLimit({ rpc } as unknown as SupabaseClient, 'la-taberna', menu, '203.0.113.7')).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith('hit_rate_limit', {
      p_key: expect.stringMatching(new RegExp(`^menuview:la-taberna:${menu}:[0-9a-f]{32}$`)),
      p_max_hits: 30,
      p_window_seconds: 3600,
    });
    expect(rpc).toHaveBeenCalledWith('hit_rate_limit', {
      p_key: expect.stringMatching(/^menuviewip:[0-9a-f]{32}$/),
      p_max_hits: 300,
      p_window_seconds: 3600,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('203.0.113.7');
  });

  it('cambiar el id de la carta en cada petición no evita el límite por huella', async () => {
    const hits = new Map<string, number>();
    const rpc = vi.fn(async (_fn: string, args: { p_key: string; p_max_hits: number }) => {
      const n = (hits.get(args.p_key) ?? 0) + 1;
      hits.set(args.p_key, n);
      return { data: n <= args.p_max_hits, error: null };
    });
    const admin = { rpc } as unknown as SupabaseClient;
    let allowed = 0;
    for (let i = 0; i < 400; i++) {
      const menu = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
      if (await withinMenuViewLimit(admin, 'la-taberna', menu, '203.0.113.7')) allowed += 1;
    }
    expect(allowed).toBe(300);
  });

  it('si la clave por carta se pasa del límite, no cuenta', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const menu = '11111111-1111-4111-8111-111111111111';
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null });
    expect(await withinMenuViewLimit({ rpc } as unknown as SupabaseClient, 'la-taberna', menu, '203.0.113.7')).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('con la huella agotada, corta antes y no toca la clave por carta', async () => {
    const rpc = vi.fn(async () => ({ data: false, error: null }));
    const menu = '11111111-1111-4111-8111-111111111111';
    expect(await withinMenuViewLimit({ rpc } as unknown as SupabaseClient, 'la-taberna', menu, '203.0.113.7')).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('hit_rate_limit', expect.objectContaining({ p_key: expect.stringMatching(/^menuviewip:/) }));
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('menuview:la-taberna');
  });
});
