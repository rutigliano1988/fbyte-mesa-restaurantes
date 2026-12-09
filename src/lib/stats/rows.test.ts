import { describe, expect, it } from 'vitest';
import { platformStatsJson, restaurantStatsJson } from './fixtures';
import { parsePlatformStats, parseRestaurantStats } from './rows';

describe('filas de las estadísticas', () => {
  it('restaurant_stats → estadísticas con nombres de la app', () => {
    const s = parseRestaurantStats(restaurantStatsJson());
    expect(s).toMatchObject({ timeZone: 'Europe/Madrid', today: '2026-12-09', from: '2026-12-07', previousFrom: '2026-12-04', capacity: 6 });
    expect(s.totals).toEqual({
      reservations: 12,
      covers: 40,
      cancelled: 2,
      noShows: 1,
      pending: 1,
      cancellationRate: 0.1333,
      noShowRate: 0.0769,
      avgLeadMinutes: 1500,
      outside: { reservations: 1, covers: 2 },
      openServices: 6,
      occupancy: 1.0556,
    });
    expect(s.previous.avgLeadMinutes).toBeNull();
    expect(s.byDay[0]).toEqual({ day: '2026-12-07', reservations: 4, covers: 12, cancelled: 1, noShows: 0, online: 2, phone: 1, walkIn: 1, menuViews: 10 });
    expect(s.byService[1]).toEqual({ name: 'Cena', reservations: 6, covers: 22, openServices: 3, occupancy: 1.2222 });
    expect(s.bySource.map((x) => x.source)).toEqual(['online', 'phone', 'walk_in']);
    expect(s.menus[0]).toEqual({ id: 'm1', name: 'Carta', active: true, views: 12 });
    expect(s.menuViewsSince).toBe('2026-12-01');
  });

  it('lanza si falta algo o un dato no tiene la forma esperada', () => {
    const missing: Record<string, unknown> = restaurantStatsJson();
    delete missing.by_day;
    expect(() => parseRestaurantStats(missing)).toThrow();
    expect(() => parseRestaurantStats({ ...restaurantStatsJson(), today: '09/12/2026' })).toThrow();
    expect(() => parseRestaurantStats({ ...restaurantStatsJson(), by_source: [{ source: 'fax', reservations: 1, covers: 1 }] })).toThrow();
    expect(() => parseRestaurantStats(null)).toThrow();
  });

  it('platform_stats → métricas globales', () => {
    expect(parsePlatformStats(platformStatsJson())).toEqual({
      month: '2026-12-01',
      restaurants: { setup: 2, active: 5, disabled: 1 },
      thisMonth: 120,
      lastMonth: 100,
      bySource: [
        { source: 'online', reservations: 70 },
        { source: 'phone', reservations: 40 },
        { source: 'walk_in', reservations: 10 },
      ],
      top: [
        { id: 'r1', name: 'La Taberna', reservations: 50 },
        { id: 'r2', name: 'Casa Pepe', reservations: 30 },
      ],
    });
    expect(() => parsePlatformStats({ ...platformStatsJson(), this_month: -1 })).toThrow();
  });
});
