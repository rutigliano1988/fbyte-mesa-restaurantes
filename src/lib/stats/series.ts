import { SOURCE_LABELS_ES } from '@/lib/reservations/codes';
import { formatDayEs } from '@/lib/reservations/time';
import { isWeekday, WEEKDAY_LABELS_ES } from '@/lib/schedule';
import type { ChartDatum } from './chart';
import type { RestaurantStats, StatsSummary } from './rows';

/** Como mucho, estos caracteres en la etiqueta corta del eje (la entera sale en la tabla). */
const SHORT_LABEL_MAX = 12;

function shorten(text: string): string {
  const chars = [...text];
  return chars.length <= SHORT_LABEL_MAX ? text : `${chars.slice(0, SHORT_LABEL_MAX - 1).join('')}…`;
}

/** Comensales por día: «Lunes 07/12/2026» (eje: «07/12»). */
export function coversByDay(days: RestaurantStats['byDay']): ChartDatum[] {
  return days.map((d) => ({ label: formatDayEs(d.day), shortLabel: `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}`, value: d.covers }));
}

/** Comensales por día de la semana, de lunes a domingo (eje: «Lun», «Mar»…). */
export function coversByWeekday(rows: RestaurantStats['byWeekday']): ChartDatum[] {
  return rows.map((w) => {
    const label = isWeekday(w.weekday) ? WEEKDAY_LABELS_ES[w.weekday] : String(w.weekday);
    return { label, shortLabel: label.slice(0, 3), value: w.covers };
  });
}

/** Comensales por servicio, en orden de inicio, y «Fuera de horario» al final si hubo alguno. */
export function coversByService(services: RestaurantStats['byService'], outside: StatsSummary['outside']): ChartDatum[] {
  const rows = services.map((s) => ({ label: s.name, shortLabel: shorten(s.name), value: s.covers }));
  return outside.covers > 0 ? [...rows, { label: 'Fuera de horario', shortLabel: 'Fuera de hor.', value: outside.covers }] : rows;
}

/** Comensales por origen: Online, Teléfono y Walk-in. */
export function coversBySource(rows: RestaurantStats['bySource']): ChartDatum[] {
  return rows.map((r) => ({ label: SOURCE_LABELS_ES[r.source], shortLabel: SOURCE_LABELS_ES[r.source], value: r.covers }));
}
