import type { Locale } from '@/lib/i18n/locales';
import { ca } from './ca';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import type { BookingMessages } from './types';

export type { BookingError, BookingFieldError, BookingMessages } from './types';
export { BOOKING_ERRORS, BOOKING_FIELD_ERRORS } from './types';

export const BOOKING_MESSAGES: Record<Locale, BookingMessages> = { es, en, ca, fr, de, it };

export function getBookingMessages(locale: Locale): BookingMessages {
  return BOOKING_MESSAGES[locale];
}
