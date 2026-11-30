import { serviceDateOf, type ExceptionConfig, type ServiceConfig } from './day';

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
