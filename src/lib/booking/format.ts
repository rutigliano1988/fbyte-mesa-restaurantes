import type { Locale } from '@/lib/i18n/locales';

/** Idioma de la web → formato de Intl (fechas en el idioma del comensal). */
export const INTL_LOCALES: Record<Locale, string> = { es: 'es-ES', en: 'en-GB', ca: 'ca-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(locale: Locale, timeZone: string, withYear: boolean): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}|${withYear}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(INTL_LOCALES[locale], {
      timeZone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(withYear ? { year: 'numeric' } : {}),
    });
    formatters.set(key, f);
  }
  return f;
}

/** Instante → 'viernes, 14 de junio de 2030' en el idioma y la zona del restaurante. */
export function formatLongDate(ms: number, locale: Locale, timeZone: string, withYear = true): string {
  return formatter(locale, timeZone, withYear).format(new Date(ms));
}

/** Fecha AAAA-MM-DD (día de servicio) → 'viernes, 14 de junio de 2030'. */
export function formatIsoDate(date: string, locale: Locale, withYear = true): string {
  return formatter(locale, 'UTC', withYear).format(new Date(`${date}T12:00:00Z`));
}

/** Primera letra en mayúscula (Intl da «viernes» en minúscula en castellano). */
export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/** Nombre del mes de un calendario: 'junio de 2030'. */
export function formatMonth(month: string, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-01T12:00:00Z`));
}

/** Iniciales de los días de la semana, de lunes a domingo: ['L', 'M', …] o ['lun', 'mar', …]. */
export function weekdayNames(locale: Locale, style: 'narrow' | 'short' | 'long'): string[] {
  const f = new Intl.DateTimeFormat(INTL_LOCALES[locale], { timeZone: 'UTC', weekday: style });
  // 2024-01-01 fue lunes.
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2024, 0, 1 + i, 12))));
}
