import { z } from 'zod';
import { LOCALES, type Locale } from '@/lib/i18n/locales';
import { RESERVATION_STATUSES, type ReservationStatus } from '@/lib/reservations/codes';
import { toExceptionConfigs, toServiceConfigs, type ExceptionRow, type ServiceRow } from '@/lib/reservations/rows';
import type { PublicBookingDay } from './online';

const int = z.number().int();
const instant = z.string().transform((v, ctx) => {
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) {
    ctx.addIssue({ code: 'custom', message: 'fecha no válida' });
    return z.NEVER;
  }
  return ms;
});

const daySchema = z.object({
  timezone: z.string(),
  settings: z.object({
    default_duration_min: int,
    duration_rules: z.array(z.object({ min_party: int, max_party: int, duration_min: int })),
    min_advance_min: int,
    max_advance_days: int,
    max_online_party: int,
    cancel_limit_hours: int,
    auto_confirm: z.boolean(),
  }),
  services: z.array(
    z.object({ id: z.string(), name: z.string(), weekday: int, start_minute: int, end_minute: int, last_booking_minute: int.nullable(), slot_interval_min: int }),
  ),
  exceptions: z.array(
    z.object({
      date_from: z.string(),
      date_to: z.string(),
      kind: z.enum(['closed', 'custom']),
      custom_services: z.array(z.object({ name: z.string(), start_minute: int, end_minute: int })),
    }),
  ),
  zones: z.array(z.object({ id: z.string(), name: z.string(), position: int })),
  tables: z.array(z.object({ id: z.string(), zone_id: z.string(), name: z.string(), min_capacity: int, max_capacity: int, position: int })),
  occupancy: z.array(z.object({ table_id: z.string(), starts_at: instant, ends_at: instant })),
  blocks: z.array(z.object({ table_id: z.string().nullable(), starts_at: instant, ends_at: instant })),
});

/** JSON de get_public_booking_day → día público (null si el restaurante no acepta reservas online). Lanza si la forma no cuadra. */
export function parsePublicBookingDay(json: unknown): PublicBookingDay | null {
  if (json === null || json === undefined) return null;
  const d = daySchema.parse(json);
  const zones = new Map(d.zones.map((z) => [z.id, z]));
  const s = d.settings;
  return {
    timezone: d.timezone,
    rules: {
      defaultDurationMin: s.default_duration_min,
      durationRules: s.duration_rules.map((r) => ({ minParty: r.min_party, maxParty: r.max_party, durationMin: r.duration_min })),
      minAdvanceMin: s.min_advance_min,
      maxAdvanceDays: s.max_advance_days,
      maxOnlineParty: s.max_online_party,
      cancelLimitHours: s.cancel_limit_hours,
      autoConfirm: s.auto_confirm,
    },
    services: toServiceConfigs(d.services as ServiceRow[]),
    exceptions: toExceptionConfigs(d.exceptions as ExceptionRow[]),
    zones: d.zones,
    tables: d.tables.flatMap((t) => {
      const zone = zones.get(t.zone_id);
      if (!zone) return [];
      return [
        {
          id: t.id,
          zoneId: zone.id,
          zoneName: zone.name,
          zonePosition: zone.position,
          name: t.name,
          minCapacity: t.min_capacity,
          maxCapacity: t.max_capacity,
          onlineBookable: true,
          active: true,
          position: t.position,
        },
      ];
    }),
    // Sin ids de reserva: el día público no los trae (la propia, al modificar, ya viene quitada).
    occupancy: d.occupancy.map((o) => ({ reservationId: '', tableId: o.table_id, startMs: o.starts_at, endMs: o.ends_at })),
    blocks: d.blocks.map((b, i) => ({ id: String(i), tableId: b.table_id, startMs: b.starts_at, endMs: b.ends_at, reason: null })),
  };
}

export type PublicReservation = {
  status: ReservationStatus;
  startMs: number;
  endMs: number;
  partySize: number;
  customerName: string | null;
  notes: string | null;
  locale: Locale;
  zoneId: string | null;
  zoneName: string | null;
  changeUntilMs: number;
  canChange: boolean;
  onlineEnabled: boolean;
};

const reservationSchema = z.object({
  status: z.enum(RESERVATION_STATUSES),
  starts_at: instant,
  ends_at: instant,
  party_size: int,
  customer_name: z.string().nullable(),
  notes: z.string().nullable(),
  locale: z.enum(LOCALES),
  zone_id: z.string().nullable(),
  zone_name: z.string().nullable(),
  change_until: instant,
  can_change: z.boolean(),
  online_enabled: z.boolean(),
});

/** JSON de get_public_reservation → reserva del enlace (null si no existe). Sin teléfono ni email: la función no los devuelve. */
export function parsePublicReservation(json: unknown): PublicReservation | null {
  if (json === null || json === undefined) return null;
  const r = reservationSchema.parse(json);
  return {
    status: r.status,
    startMs: r.starts_at,
    endMs: r.ends_at,
    partySize: r.party_size,
    customerName: r.customer_name,
    notes: r.notes,
    locale: r.locale,
    zoneId: r.zone_id,
    zoneName: r.zone_name,
    changeUntilMs: r.change_until,
    canChange: r.can_change,
    onlineEnabled: r.online_enabled,
  };
}
