import { localParts, formatTime } from '@/lib/reservations/time';
import { formatDateEs } from '@/lib/schedule';

/** Instante → 'dd/mm/aaaa' en la zona del restaurante. */
export function dateInZone(ms: number, timeZone: string): string {
  return formatDateEs(localParts(ms, timeZone).date);
}

/** Instante → 'dd/mm/aaaa HH:MM' en la zona del restaurante. */
export function dateTimeInZone(ms: number, timeZone: string): string {
  return `${dateInZone(ms, timeZone)} ${formatTime(ms, timeZone)}`;
}

/** Fecha de hoy en la zona del restaurante, AAAA-MM-DD (para nombres de archivo). */
export function isoDateInZone(ms: number, timeZone: string): string {
  return localParts(ms, timeZone).date;
}

/** '1 visita', '3 visitas'. */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
