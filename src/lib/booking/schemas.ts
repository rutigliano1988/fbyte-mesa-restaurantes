import { z } from 'zod';
import { BOOKING_FIELD_ERRORS, type BookingFieldError } from '@/lib/i18n/booking';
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
// guid y no uuid: acepta lo mismo que el tipo uuid de PostgreSQL (uuid estricto exige versión y variante).
const zoneId = z.guid().nullable();
const slug = z.string().trim().toLowerCase().refine(isValidSlug);
const token = z.string().min(1).max(64);
/** Controles (Cc) y mitades de par suplente sueltas (Cs); las notas admiten además salto de línea y tabulación. */
const hasControl = (v: string) => /[\p{Cc}\p{Cs}]/u.test(v);
const hasBadNotesChar = (v: string) => hasControl(v.replace(/[\n\t]/g, ''));

export const bookingDetailsSchema = z.object({
  name: z
    .string(code('nameRequired'))
    .trim()
    .min(1, code('nameRequired'))
    .max(120, code('nameTooLong'))
    // Sin controles y con al menos una letra o un número: no pasa un nombre hecho solo de invisibles.
    .refine((v) => !hasControl(v) && /[\p{L}\p{N}]/u.test(v), code('nameRequired')),
  // Deliberadamente más estricto que la BD: los proveedores de email no manejan bien los IDN.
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
    .refine((v) => !hasBadNotesChar(v), code('notesInvalid'))
    .nullish()
    .transform((v) => (v == null || v === '' ? null : v)),
  privacy: z.literal(true, code('privacyRequired')),
  marketing: z.boolean().default(false),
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
  token: token.nullable(),
});
export type SlotsRequest = z.input<typeof slotsRequestSchema>;

/** Cambiar día, hora, personas o zona con el token. */
export const modifyRequestSchema = z.object({ slug, token, date: isoDate, partySize: partySchema, startsAt: instant, zoneId });
export type ModifyRequest = z.input<typeof modifyRequestSchema>;

export const cancelRequestSchema = z.object({ slug, token });
export type CancelRequest = z.input<typeof cancelRequestSchema>;

/** Primer código de error de cada campo (los que no son de un campo conocido no salen). */
export function fieldCodes(error: z.ZodError): Partial<Record<string, BookingFieldError>> {
  const out: Partial<Record<string, BookingFieldError>> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !(key in out) && (BOOKING_FIELD_ERRORS as readonly string[]).includes(issue.message)) {
      out[key] = issue.message as BookingFieldError;
    }
  }
  return out;
}
