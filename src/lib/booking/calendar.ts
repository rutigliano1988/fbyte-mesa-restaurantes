import { addDays, weekdayOf } from '@/lib/reservations/time';

/** '2027-03-15' → '2027-03'. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** '2027-12' + 1 → '2028-01'. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function daysIn(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Semanas del mes, de lunes a domingo; null en los huecos de antes del día 1 y de después del último. */
export function monthGrid(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const cells: (string | null)[] = Array.from({ length: weekdayOf(first) - 1 }, () => null);
  for (let d = 1; d <= daysIn(month); d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export type CalendarKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';
export const CALENDAR_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

/** La tecla, si la maneja el calendario; con Alt, Ctrl o Meta, no (son atajos del navegador o del lector de pantalla). */
export function calendarKey(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): CalendarKey | null {
  if (e.altKey || e.ctrlKey || e.metaKey || !CALENDAR_KEYS.includes(e.key)) return null;
  return e.key as CalendarKey;
}

/**
 * Teclado del calendario (patrón «date picker» de WAI-ARIA): flechas de día en día y de semana en semana, Inicio y Fin
 * al lunes y al domingo, Re Pág y Av Pág al mes anterior y siguiente (mismo día o el último del mes). Nunca sale de
 * [min, max].
 */
export function moveDate(date: string, key: CalendarKey, bounds: { min: string; max: string }): string {
  let next = date;
  if (key === 'ArrowLeft') next = addDays(date, -1);
  else if (key === 'ArrowRight') next = addDays(date, 1);
  else if (key === 'ArrowUp') next = addDays(date, -7);
  else if (key === 'ArrowDown') next = addDays(date, 7);
  else if (key === 'Home') next = addDays(date, 1 - weekdayOf(date));
  else if (key === 'End') next = addDays(date, 7 - weekdayOf(date));
  else {
    const month = addMonths(monthOf(date), key === 'PageUp' ? -1 : 1);
    next = `${month}-${String(Math.min(Number(date.slice(8)), daysIn(month))).padStart(2, '0')}`;
  }
  return next < bounds.min ? bounds.min : next > bounds.max ? bounds.max : next;
}
