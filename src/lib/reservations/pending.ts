import { type ReservationStatus } from './codes';
import { serviceDateOf, unassignedByTime, type ExceptionConfig, type ServiceConfig } from './day';

/** Días de servicio (distintos del que se está viendo) con reservas pendientes, y cuántas: [['2030-06-14', 2], …]. */
export function pendingDays(
  starts: readonly number[],
  config: { timezone: string; services: readonly ServiceConfig[]; exceptions: readonly ExceptionConfig[] },
  current: string,
): [string, number][] {
  const counts = new Map<string, number>();
  for (const ms of starts) {
    const date = serviceDateOf(ms, config.timezone, config.services, config.exceptions);
    if (date !== current) counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return [...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
}

const DAY_PARTS = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** '2030-06-15', 2 → 'sábado 15 de junio: 2 pendientes' (el texto dice qué se cuenta). */
export function pendingLinkLabel(date: string, count: number): string {
  const parts = Object.fromEntries(DAY_PARTS.formatToParts(new Date(`${date}T12:00:00Z`)).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day} de ${parts.month}: ${count} ${count === 1 ? 'pendiente' : 'pendientes'}`;
}

type Partitionable = { startMs: number; status: ReservationStatus; tableIds: readonly string[] };

/**
 * Reparto de las reservas del día (servicios y fuera de horario juntos): «pendientes» arriba (con o sin mesa), «sin mesa»
 * (activas, no pendientes) y «con mesa» (el resto, también las canceladas). Cada reserva sale en una sola lista.
 */
export function partitionDay<T extends Partitionable>(items: readonly T[]): { pending: T[]; unassigned: T[]; withTable: T[] } {
  const pending = items.filter((r) => r.status === 'pending').sort((a, b) => a.startMs - b.startMs);
  const unassigned = unassignedByTime(items).filter((r) => r.status !== 'pending');
  const taken = new Set<T>([...pending, ...unassigned]);
  const withTable = items.filter((r) => !taken.has(r));
  return { pending, unassigned, withTable };
}
