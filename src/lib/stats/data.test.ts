import { describe, expect, it, vi } from 'vitest';
import { platformStatsJson, restaurantStatsJson } from './fixtures';

vi.mock('server-only', () => ({}));
const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async (fn) => ({ data: fn === 'platform_stats' ? platformStatsJson() : restaurantStatsJson(), error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));

const { getPlatformStats, getRestaurantStats } = await import('./data');

describe('lectura de las estadísticas', () => {
  it('getRestaurantStats manda el restaurante y las fechas a restaurant_stats y lee la respuesta', async () => {
    const s = await getRestaurantStats('r1', { from: '2026-12-07', to: '2026-12-09' });
    expect(rpc).toHaveBeenCalledWith('restaurant_stats', { p_restaurant_id: 'r1', p_from: '2026-12-07', p_to: '2026-12-09' });
    expect(s.totals.reservations).toBe(12);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(getRestaurantStats('r1', { from: '2026-12-07', to: '2026-12-09' })).rejects.toThrow('restaurant_stats: FORBIDDEN');
  });

  it('getPlatformStats llama a platform_stats sin parámetros', async () => {
    const p = await getPlatformStats();
    expect(rpc).toHaveBeenLastCalledWith('platform_stats');
    expect(p.thisMonth).toBe(120);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(getPlatformStats()).rejects.toThrow('platform_stats: FORBIDDEN');
  });
});
