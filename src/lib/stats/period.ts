import { addDays, dateParam } from '@/lib/reservations/time';
import { daysBetween, formatDateEs } from '@/lib/schedule';

/** Atajos del periodo, como salen en la URL (?periodo=…). */
export const PERIOD_PRESETS = ['este-mes', 'mes-pasado', '7', '30', '90'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PERIOD_LABELS_ES: Record<PeriodPreset, string> = {
  'este-mes': 'Este mes',
  'mes-pasado': 'Mes pasado',
  '7': 'Últimos 7 días',
  '30': 'Últimos 30 días',
  '90': 'Últimos 90 días',
};

export const DEFAULT_PRESET: PeriodPreset = '30';
/** Dos fechas a mano: como mucho un año (366 días, los dos incluidos), igual que restaurant_stats. */
export const MAX_PERIOD_DAYS = 366;
/** Años que se aceptan en las fechas a mano (lo demás no se entiende y vale el periodo por defecto). */
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** Un periodo resuelto: atajo (o null si son fechas a mano) y fechas AAAA-MM-DD, las dos incluidas. */
export type Period = { preset: PeriodPreset | null; from: string; to: string };

type SearchParams = Record<string, string | string[] | undefined>;

function isPreset(value: unknown): value is PeriodPreset {
  return typeof value === 'string' && (PERIOD_PRESETS as readonly string[]).includes(value);
}

/** Una fecha a mano: real, AAAA-MM-DD y entre 2000 y 2100; si no, null. */
function manualDate(value: string | string[] | undefined): string | null {
  const date = dateParam(value, '');
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return year >= MIN_YEAR && year <= MAX_YEAR ? date : null;
}

/** Fechas de un atajo con «hoy» (AAAA-MM-DD, en la zona del restaurante). «Este mes» va del día 1 a hoy. */
export function presetRange(preset: PeriodPreset, today: string): { from: string; to: string } {
  const firstOfMonth = `${today.slice(0, 8)}01`;
  switch (preset) {
    case 'este-mes':
      return { from: firstOfMonth, to: today };
    case 'mes-pasado': {
      const to = addDays(firstOfMonth, -1);
      return { from: `${to.slice(0, 8)}01`, to };
    }
    default:
      return { from: addDays(today, -(Number(preset) - 1)), to: today };
  }
}

/**
 * ?periodo=este-mes|mes-pasado|7|30|90 o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD → periodo. Las dos fechas mandan si son
 * válidas (reales, desde ≤ hasta y como mucho un año); si no, el atajo; lo que no se entiende (o llega repetido), «Últimos
 * 30 días».
 */
export function parsePeriod(sp: SearchParams, today: string): Period {
  const from = manualDate(sp.desde);
  const to = manualDate(sp.hasta);
  if (from && to && from <= to && daysBetween(from, to) + 1 <= MAX_PERIOD_DAYS) return { preset: null, from, to };
  const preset = isPreset(sp.periodo) ? sp.periodo : DEFAULT_PRESET;
  return { preset, ...presetRange(preset, today) };
}

/** El periodo anterior de la misma duración, justo antes (igual que restaurant_stats). */
export function previousPeriod(p: { from: string; to: string }): { from: string; to: string } {
  const days = daysBetween(p.from, p.to) + 1;
  return { from: addDays(p.from, -days), to: addDays(p.from, -1) };
}

/** Días del periodo, los dos extremos incluidos. */
export function periodDays(p: { from: string; to: string }): number {
  return daysBetween(p.from, p.to) + 1;
}

/** Parámetros de la URL de un periodo: el atajo o, si es a mano, las dos fechas. */
export function periodQuery(p: Period): Record<string, string> {
  return p.preset ? { periodo: p.preset } : { desde: p.from, hasta: p.to };
}

/** URL de un atajo (el de por defecto, sin parámetros). */
export function presetHref(base: string, preset: PeriodPreset): string {
  return preset === DEFAULT_PRESET ? base : `${base}?periodo=${preset}`;
}

/** URL de la página con ese periodo (el de por defecto, sin parámetros). */
export function periodHref(base: string, p: Period): string {
  if (p.preset) return presetHref(base, p.preset);
  return `${base}?${new URLSearchParams(periodQuery(p)).toString()}`;
}

/** 'del 01/12/2026 al 09/12/2026' (o 'el 09/12/2026' si es un solo día). */
export function rangeText(p: { from: string; to: string }): string {
  return p.from === p.to ? `el ${formatDateEs(p.from)}` : `del ${formatDateEs(p.from)} al ${formatDateEs(p.to)}`;
}

/** Título del periodo: el nombre del atajo o «Del 01/11/2026 al 15/11/2026». */
export function periodTitle(p: Period): string {
  if (p.preset) return PERIOD_LABELS_ES[p.preset];
  const text = rangeText(p);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
