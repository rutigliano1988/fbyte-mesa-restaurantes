import type { BookingError } from '@/lib/i18n/booking';

const RULES: [RegExp, BookingError][] = [
  [/SLOT_TAKEN|reservation_tables_no_overlap/, 'slotTaken'],
  [/SLOT_UNAVAILABLE/, 'unavailable'],
  [/CHANGE_CLOSED/, 'changeClosed'],
  [/BOOKING_CLOSED/, 'bookingClosed'],
  [/\bNOT_FOUND\b/, 'notFound'],
];

/**
 * Error de una función pública de la BD → código para el comensal (se traduce en su idioma). Lo desconocido es
 * «generic» y se registra con el contexto y el mensaje de PostgREST (sin datos del comensal).
 */
export function bookingError(context: string, error: { message?: string | null } | null | undefined): BookingError {
  const message = error?.message ?? '';
  for (const [pattern, code] of RULES) if (pattern.test(message)) return code;
  console.error(`[${context}]`, message || '(sin mensaje)');
  return 'generic';
}
