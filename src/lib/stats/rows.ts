import { z } from 'zod';
import { RESERVATION_SOURCES, type ReservationSource } from '@/lib/reservations/codes';

const count = z.number().int().nonnegative();
const ratio = z.number().nonnegative().nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source = z.enum(RESERVATION_SOURCES);

// Estadísticas del restaurante (restaurant_stats) ------------------------------------------------------------------
export type StatsSummary = {
  reservations: number;
  covers: number;
  cancelled: number;
  noShows: number;
  pending: number;
  cancellationRate: number | null;
  noShowRate: number | null;
  avgLeadMinutes: number | null;
  outside: { reservations: number; covers: number };
  openServices: number;
  occupancy: number | null;
};

export type StatsDay = {
  day: string;
  reservations: number;
  covers: number;
  cancelled: number;
  noShows: number;
  online: number;
  phone: number;
  walkIn: number;
  menuViews: number;
};

export type StatsService = { name: string; reservations: number; covers: number; openServices: number; occupancy: number | null };
export type StatsMenu = { id: string; name: string; active: boolean; views: number };

export type RestaurantStats = {
  timeZone: string;
  today: string;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  /** Plazas por servicio: la suma de las mesas activas. */
  capacity: number;
  totals: StatsSummary;
  previous: StatsSummary;
  byDay: StatsDay[];
  byWeekday: { weekday: number; reservations: number; covers: number }[];
  byService: StatsService[];
  bySource: { source: ReservationSource; reservations: number; covers: number }[];
  menus: StatsMenu[];
  menuViewsSince: string;
};

const summarySchema = z
  .object({
    reservations: count,
    covers: count,
    cancelled: count,
    no_shows: count,
    pending: count,
    cancellation_rate: ratio,
    no_show_rate: ratio,
    avg_lead_minutes: z.number().nonnegative().nullable(),
    outside: z.object({ reservations: count, covers: count }),
    open_services: count,
    occupancy: ratio,
  })
  .transform(
    (s): StatsSummary => ({
      reservations: s.reservations,
      covers: s.covers,
      cancelled: s.cancelled,
      noShows: s.no_shows,
      pending: s.pending,
      cancellationRate: s.cancellation_rate,
      noShowRate: s.no_show_rate,
      avgLeadMinutes: s.avg_lead_minutes,
      outside: s.outside,
      openServices: s.open_services,
      occupancy: s.occupancy,
    }),
  );

const statsSchema = z.object({
  timezone: z.string(),
  today: isoDate,
  from: isoDate,
  to: isoDate,
  previous_from: isoDate,
  previous_to: isoDate,
  capacity: count,
  totals: summarySchema,
  previous: summarySchema,
  by_day: z.array(
    z.object({
      day: isoDate,
      reservations: count,
      covers: count,
      cancelled: count,
      no_shows: count,
      online: count,
      phone: count,
      walk_in: count,
      menu_views: count,
    }),
  ),
  by_weekday: z.array(z.object({ weekday: z.number().int().min(1).max(7), reservations: count, covers: count })),
  by_service: z.array(z.object({ name: z.string(), reservations: count, covers: count, open_services: count, occupancy: ratio })),
  by_source: z.array(z.object({ source, reservations: count, covers: count })),
  menus: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean(), views: count })),
  menu_views_since: isoDate,
});

/** JSON de restaurant_stats → estadísticas. Lanza si no tiene la forma esperada. */
export function parseRestaurantStats(json: unknown): RestaurantStats {
  const d = statsSchema.parse(json);
  return {
    timeZone: d.timezone,
    today: d.today,
    from: d.from,
    to: d.to,
    previousFrom: d.previous_from,
    previousTo: d.previous_to,
    capacity: d.capacity,
    totals: d.totals,
    previous: d.previous,
    byDay: d.by_day.map((x) => ({
      day: x.day,
      reservations: x.reservations,
      covers: x.covers,
      cancelled: x.cancelled,
      noShows: x.no_shows,
      online: x.online,
      phone: x.phone,
      walkIn: x.walk_in,
      menuViews: x.menu_views,
    })),
    byWeekday: d.by_weekday,
    byService: d.by_service.map((x) => ({
      name: x.name,
      reservations: x.reservations,
      covers: x.covers,
      openServices: x.open_services,
      occupancy: x.occupancy,
    })),
    bySource: d.by_source,
    menus: d.menus,
    menuViewsSince: d.menu_views_since,
  };
}

// Métricas globales (platform_stats) -------------------------------------------------------------------------------
export type PlatformStats = {
  /** Primer día de este mes (Madrid). */
  month: string;
  restaurants: { setup: number; active: number; disabled: number };
  thisMonth: number;
  lastMonth: number;
  bySource: { source: ReservationSource; reservations: number }[];
  top: { id: string; name: string; reservations: number }[];
};

const platformSchema = z.object({
  month: isoDate,
  restaurants: z.object({ setup: count, active: count, disabled: count }),
  this_month: count,
  last_month: count,
  by_source: z.array(z.object({ source, reservations: count })),
  top: z.array(z.object({ id: z.string(), name: z.string(), reservations: count })),
});

/** JSON de platform_stats → métricas globales. Lanza si no tiene la forma esperada. */
export function parsePlatformStats(json: unknown): PlatformStats {
  const d = platformSchema.parse(json);
  return {
    month: d.month,
    restaurants: d.restaurants,
    thisMonth: d.this_month,
    lastMonth: d.last_month,
    bySource: d.by_source,
    top: d.top,
  };
}
