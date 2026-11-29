import { z } from 'zod';
import type { BookingFieldError } from '@/lib/i18n/booking';
import { LOCALES } from '@/lib/i18n/locales';
import { normalizePhoneE164 } from '@/lib/reservations/phone';
import { isValidSlug } from '@/lib/slug';
import { isRealDate } from '@/lib/validation/schedule';

/**
 * Esquemas del formulario público, iguales en el navegador y en el servidor. Los mensajes son códigos
 * (BookingFieldError): cada lado los traduce al idioma del comensal con getBookingMessages(locale).fields.
 */
const code = (c: BookingFieldError) => ({ message: c });

const partySchema = z.number(code('partyInvalid')).int(code('partyInvalid')).min(1, code('partyInvalid')).max(50, code('partyInvalid'));
const isoDate = z.string(code('pickDate')).regex(/^\d{4}-\d{2}-\d{2}$/, code('pickDate')).refine(isRealDate, code('pickDate'));
const instant = z.iso.datetime({ offset: true, ...code('pickTime') });
const zoneId = z.uuid().nullable();
const slug = z.string().refine(isValidSlug);

export const bookingDetailsSchema = z.object({
  name: z.string(code('nameRequired')).trim().min(1, code('nameRequired')).max(120, code('nameTooLong')),
  email: z
    .string(code('emailInvalid'))
    .trim()
    .toLowerCase()
    .max(254, code('emailInvalid'))
    .pipe(z.email(code('emailInvalid'))),
  phone: z
    .string(code('phoneRequired'))
    .trim()
    .min(1, code('phoneRequired'))
    .transform((v, ctx) => {
      const phone = normalizePhoneE164(v);
      if (!phone) {
        ctx.addIssue({ code: 'custom', message: 'phoneInvalid' satisfies BookingFieldError });
        return z.NEVER;
      }
      return phone;
    }),
  notes: z
    .string()
    .trim()
    .max(500, code('notesTooLong'))
    .transform((v) => (v === '' ? null : v)),
  privacy: z.literal(true, code('privacyRequired')),
  marketing: z.boolean(),
});

/** Lo que escribe el comensal (la casilla de privacidad puede llegar sin marcar: el esquema lo rechaza). */
export type BookingDetailsInput = Omit<z.input<typeof bookingDetailsSchema>, 'privacy'> & { privacy: boolean };

/** Alta online (lo que manda el navegador a la acción). */
export const bookingRequestSchema = bookingDetailsSchema.extend({
  slug,
  /** Día de servicio elegido (para las horas alternativas si la elegida se ocupa). */
  date: isoDate,
  partySize: partySchema,
  startsAt: instant,
  zoneId,
  locale: z.enum(LOCALES),
  turnstileToken: z.string().max(2048),
});
export type BookingRequest = Omit<z.input<typeof bookingRequestSchema>, 'privacy'> & { privacy: boolean };

/** Horas libres de un día (al reservar o al modificar con el token). */
export const slotsRequestSchema = z.object({
  slug,
  date: isoDate,
  partySize: partySchema,
  zoneId,
  token: z.string().max(64).nullable(),
});
export type SlotsRequest = z.input<typeof slotsRequestSchema>;

/** Cambiar día, hora, personas o zona con el token. */
export const modifyRequestSchema = z.object({ slug, token: z.string().max(64), date: isoDate, partySize: partySchema, startsAt: instant, zoneId });
export type ModifyRequest = z.input<typeof modifyRequestSchema>;

export const cancelRequestSchema = z.object({ slug, token: z.string().max(64) });
export type CancelRequest = z.input<typeof cancelRequestSchema>;

/** Primer código de error de cada campo (los que no son de un campo conocido no salen). */
export function fieldCodes(error: z.ZodError): Partial<Record<string, BookingFieldError>> {
  const out: Partial<Record<string, BookingFieldError>> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !(key in out)) out[key] = issue.message as BookingFieldError;
  }
  return out;
}
