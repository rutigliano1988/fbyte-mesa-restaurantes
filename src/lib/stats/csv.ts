import { excelCsv } from '@/lib/customers/csv';
import { formatDateEs } from '@/lib/schedule';
import type { StatsDay } from './rows';

export const STATS_CSV_HEADER = [
  'Fecha',
  'Reservas',
  'Comensales',
  'Canceladas',
  'No-shows',
  'Online',
  'Teléfono',
  'Walk-in',
  'Visitas a la carta',
] as const;

/**
 * Una fila por día del periodo, en el mismo formato que el CSV de clientes (UTF-8 con BOM, «;», fechas dd/mm/aaaa).
 * Reservas, comensales y el reparto por origen cuentan las reservas efectivas. Sin datos personales.
 */
export function statsCsv(days: readonly StatsDay[]): string {
  return excelCsv(
    STATS_CSV_HEADER,
    days.map((d) => [
      formatDateEs(d.day),
      String(d.reservations),
      String(d.covers),
      String(d.cancelled),
      String(d.noShows),
      String(d.online),
      String(d.phone),
      String(d.walkIn),
      String(d.menuViews),
    ]),
  );
}

/** estadisticas-<slug>-<desde>-<hasta>.csv (fechas AAAA-MM-DD: un nombre de archivo no admite «/»). */
export function statsCsvFileName(slug: string, from: string, to: string): string {
  return `estadisticas-${slug}-${from}-${to}.csv`;
}
