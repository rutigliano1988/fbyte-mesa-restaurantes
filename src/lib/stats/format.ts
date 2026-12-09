/** Formatos de las estadísticas en castellano de España (los espacios antes de «%» son duros, como los pone Intl). */

const integer = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const month = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
/** Por debajo de 2 días, la antelación va en horas; desde ahí, en días. */
const LEAD_DAYS_FROM = 2 * MINUTES_PER_DAY;

/** 12345 → '12.345'. */
export function formatInt(n: number): string {
  return integer.format(n);
}

/** Proporción (0,8125) → '81 %'; puede pasar de 100 % (1,3333 → '133 %'). null → '—'. */
export function formatRatio(ratio: number | null): string {
  return ratio === null ? '—' : percent.format(ratio);
}

/** Antelación media en minutos → 'Menos de 1 h', '5 h' (menos de 2 días) o '3 días'. null → '—'. */
export function formatLead(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < MINUTES_PER_HOUR) return 'Menos de 1 h';
  if (minutes < LEAD_DAYS_FROM) return `${formatInt(Math.round(minutes / MINUTES_PER_HOUR))} h`;
  return `${formatInt(Math.round(minutes / MINUTES_PER_DAY))} días`;
}

export type VariationKind = 'up' | 'down' | 'same' | 'new' | 'none';
export type Variation = { kind: VariationKind; percent: number | null };

/**
 * Variación respecto al periodo anterior, en % redondeado. Si el anterior es 0: «Nuevo» (o «Igual» si los dos son 0).
 * Si falta alguno de los dos (null: no hay base para calcularlo), no se compara.
 */
export function variation(current: number | null, previous: number | null): Variation {
  if (current === null || previous === null) return { kind: 'none', percent: null };
  if (previous === 0) return current === 0 ? { kind: 'same', percent: 0 } : { kind: 'new', percent: null };
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { kind: 'same', percent: 0 };
  return { kind: pct > 0 ? 'up' : 'down', percent: Math.abs(pct) };
}

/** Flecha (decorativa: el texto ya lo dice) y texto de una variación. */
export function variationText(v: Variation): { arrow: string | null; text: string } {
  switch (v.kind) {
    case 'up':
      return { arrow: '▲', text: `Sube un ${percent.format((v.percent ?? 0) / 100)}` };
    case 'down':
      return { arrow: '▼', text: `Baja un ${percent.format((v.percent ?? 0) / 100)}` };
    case 'same':
      return { arrow: '=', text: 'Igual' };
    case 'new':
      return { arrow: '▲', text: 'Nuevo' };
    default:
      return { arrow: null, text: 'Sin datos para comparar' };
  }
}

/** '1 reserva', '3 reservas' (con separador de miles). */
export function countText(n: number, one: string, many: string): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

/** Mes de una fecha AAAA-MM-DD: '2026-12-01' → 'diciembre de 2026'. */
export function monthTitle(isoDate: string): string {
  return month.format(new Date(`${isoDate}T00:00:00Z`));
}
