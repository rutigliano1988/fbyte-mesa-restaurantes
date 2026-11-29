import { getAvailableSlots, type BlockSpan, type BookingTable, type Occupancy } from '@/lib/reservations/availability';
import type { ReservationStatus } from '@/lib/reservations/codes';
import { servicesForDate, type ExceptionConfig, type ServiceConfig } from '@/lib/reservations/day';
import { durationFor, type BookingSettings } from '@/lib/reservations/settings';
import { addDays, localParts } from '@/lib/reservations/time';
import { minutesToTime } from '@/lib/schedule';

/** Reglas que mira la reserva online. */
export type OnlineRules = Pick<
  BookingSettings,
  'defaultDurationMin' | 'durationRules' | 'minAdvanceMin' | 'maxAdvanceDays' | 'maxOnlineParty' | 'cancelLimitHours' | 'autoConfirm'
>;

export type PublicZone = { id: string; name: string; position: number };

/** Un día público (get_public_booking_day): sin datos personales; mesas, solo las online y activas. */
export type PublicBookingDay = {
  timezone: string;
  rules: OnlineRules;
  services: ServiceConfig[];
  exceptions: ExceptionConfig[];
  zones: PublicZone[];
  tables: BookingTable[];
  occupancy: Occupancy[];
  blocks: BlockSpan[];
};

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Antelación: no antes de ahora + mínimo, ni después de ahora + días máximos. */
export function bookingWindow(nowMs: number, rules: Pick<OnlineRules, 'minAdvanceMin' | 'maxAdvanceDays'>): { notBeforeMs: number; notAfterMs: number } {
  return { notBeforeMs: nowMs + rules.minAdvanceMin * MINUTE, notAfterMs: nowMs + rules.maxAdvanceDays * DAY };
}

/** Por encima del máximo online es una solicitud al restaurante (pendiente y sin mesa). */
export function isGroupRequest(partySize: number, rules: Pick<OnlineRules, 'maxOnlineParty'>): boolean {
  return partySize > rules.maxOnlineParty;
}

export type OnlineSlot = { minute: number; startMs: number; label: string; available: boolean };
export type SlotGroup = { serviceKey: string; serviceName: string; slots: OnlineSlot[] };

/**
 * Horas de un día para la web, agrupadas por servicio: dentro de la antelación y, hasta el máximo online, con hueco si
 * queda una mesa online (de la zona, si se elige) libre toda la duración. Una solicitud de grupo no mira mesas: todas
 * las horas ofrecidas valen. Los servicios sin ninguna hora no salen.
 */
export function onlineSlots(day: PublicBookingDay, date: string, partySize: number, zoneId: string | null, nowMs: number = Date.now()): SlotGroup[] {
  const group = isGroupRequest(partySize, day.rules);
  const slots = getAvailableSlots({
    date,
    timeZone: day.timezone,
    services: servicesForDate(date, day.services, day.exceptions),
    partySize,
    durationMin: durationFor(partySize, day.rules),
    tables: day.tables,
    occupancy: day.occupancy,
    blocks: day.blocks,
    zoneId,
    onlineOnly: true,
    ...bookingWindow(nowMs, day.rules),
  });
  const groups: SlotGroup[] = [];
  for (const s of slots) {
    let g = groups.find((x) => x.serviceKey === s.serviceKey);
    if (!g) {
      g = { serviceKey: s.serviceKey, serviceName: s.serviceName, slots: [] };
      groups.push(g);
    }
    g.slots.push({ minute: s.minute, startMs: s.startMs, label: minutesToTime(s.minute), available: group || s.table !== null });
  }
  return groups;
}

/** Las horas libres más cercanas a la pedida (sin ella), por cercanía y, a igualdad, la de antes; en orden de hora. */
export function nearestAlternatives(groups: readonly SlotGroup[], startMs: number, limit = 4): OnlineSlot[] {
  return groups
    .flatMap((g) => g.slots)
    .filter((s) => s.available && s.startMs !== startMs)
    .sort((a, b) => Math.abs(a.startMs - startMs) - Math.abs(b.startMs - startMs) || a.startMs - b.startMs)
    .slice(0, limit)
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * Días que se pueden elegir en el calendario: los que tienen alguna hora dentro de la antelación (sin mirar mesas).
 * Empieza en la víspera (de madrugada aún se puede reservar la cena que pasa de medianoche).
 */
export function openDates(day: Pick<PublicBookingDay, 'timezone' | 'rules' | 'services' | 'exceptions'>, nowMs: number = Date.now()): string[] {
  const today = localParts(nowMs, day.timezone).date;
  const window = bookingWindow(nowMs, day.rules);
  const out: string[] = [];
  for (let i = -1; i <= day.rules.maxAdvanceDays + 1; i++) {
    const date = addDays(today, i);
    const slots = getAvailableSlots({
      date,
      timeZone: day.timezone,
      services: servicesForDate(date, day.services, day.exceptions),
      partySize: 1,
      durationMin: 15,
      tables: [],
      occupancy: [],
      blocks: [],
      ...window,
    });
    if (slots.length > 0) out.push(date);
  }
  return out;
}

/** Hasta cuándo el comensal puede cambiar o cancelar: el inicio menos el límite de cancelación. */
export function changeDeadline(startMs: number, cancelLimitHours: number): number {
  return startMs - cancelLimitHours * 3_600_000;
}

/** Igual que public.customer_can_change: pendiente o confirmada y antes del límite. */
export function canChangeOnline(status: ReservationStatus, startMs: number, cancelLimitHours: number, nowMs: number): boolean {
  return (status === 'pending' || status === 'confirmed') && nowMs < changeDeadline(startMs, cancelLimitHours);
}
