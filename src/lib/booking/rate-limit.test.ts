import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));

const { clientIpFrom, rateLimitKeys, withinRateLimit } = await import('./rate-limit');

beforeEach(() => vi.stubEnv('MANAGE_TOKEN_SECRET', 's'.repeat(32)));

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
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'caída' } }));
    expect(await withinRateLimit({ rpc } as unknown as SupabaseClient, 'token', 'la-taberna', '203.0.113.7')).toBe(true);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
