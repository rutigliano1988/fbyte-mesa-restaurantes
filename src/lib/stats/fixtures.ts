import { parsePlatformStats, parseRestaurantStats, type PlatformStats, type RestaurantStats } from './rows';

/** JSON de restaurant_stats de ejemplo (del 07/12/2026, lunes, al 09/12/2026), como lo devuelve la BD. Solo pruebas. */
export function restaurantStatsJson() {
  return {
    timezone: 'Europe/Madrid',
    today: '2026-12-09',
    from: '2026-12-07',
    to: '2026-12-09',
    previous_from: '2026-12-04',
    previous_to: '2026-12-06',
    capacity: 6,
    totals: {
      reservations: 12,
      covers: 40,
      cancelled: 2,
      no_shows: 1,
      pending: 1,
      cancellation_rate: 0.1333,
      no_show_rate: 0.0769,
      avg_lead_minutes: 1500,
      outside: { reservations: 1, covers: 2 },
      open_services: 6,
      occupancy: 1.0556,
    },
    previous: {
      reservations: 10,
      covers: 40,
      cancelled: 0,
      no_shows: 0,
      pending: 0,
      cancellation_rate: 0,
      no_show_rate: 0,
      avg_lead_minutes: null,
      outside: { reservations: 0, covers: 0 },
      open_services: 6,
      occupancy: 1.1111,
    },
    by_day: [
      { day: '2026-12-07', reservations: 4, covers: 12, cancelled: 1, no_shows: 0, online: 2, phone: 1, walk_in: 1, menu_views: 10 },
      { day: '2026-12-08', reservations: 3, covers: 10, cancelled: 0, no_shows: 1, online: 1, phone: 2, walk_in: 0, menu_views: 0 },
      { day: '2026-12-09', reservations: 5, covers: 18, cancelled: 1, no_shows: 0, online: 3, phone: 1, walk_in: 1, menu_views: 5 },
    ],
    by_weekday: [
      { weekday: 1, reservations: 4, covers: 12 },
      { weekday: 2, reservations: 3, covers: 10 },
      { weekday: 3, reservations: 5, covers: 18 },
      { weekday: 4, reservations: 0, covers: 0 },
      { weekday: 5, reservations: 0, covers: 0 },
      { weekday: 6, reservations: 0, covers: 0 },
      { weekday: 7, reservations: 0, covers: 0 },
    ],
    by_service: [
      { name: 'Comida', reservations: 5, covers: 16, open_services: 3, occupancy: 0.8889 },
      { name: 'Cena', reservations: 6, covers: 22, open_services: 3, occupancy: 1.2222 },
    ],
    by_source: [
      { source: 'online', reservations: 6, covers: 20 },
      { source: 'phone', reservations: 4, covers: 12 },
      { source: 'walk_in', reservations: 2, covers: 8 },
    ],
    menus: [
      { id: 'm1', name: 'Carta', active: true, views: 12 },
      { id: 'm2', name: 'Vinos', active: true, views: 3 },
      { id: 'm3', name: 'Postres', active: true, views: 0 },
    ],
    menu_views_since: '2026-12-01',
  };
}

/** Las mismas estadísticas ya leídas. */
export function sampleStats(): RestaurantStats {
  return parseRestaurantStats(restaurantStatsJson());
}

/** JSON de platform_stats de ejemplo (diciembre de 2026). Solo pruebas. */
export function platformStatsJson() {
  return {
    month: '2026-12-01',
    restaurants: { setup: 2, active: 5, disabled: 1 },
    this_month: 120,
    last_month: 100,
    by_source: [
      { source: 'online', reservations: 70 },
      { source: 'phone', reservations: 40 },
      { source: 'walk_in', reservations: 10 },
    ],
    top: [
      { id: 'r1', name: 'La Taberna', reservations: 50 },
      { id: 'r2', name: 'Casa Pepe', reservations: 30 },
    ],
  };
}

export function samplePlatformStats(): PlatformStats {
  return parsePlatformStats(platformStatsJson());
}
