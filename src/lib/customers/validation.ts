import { z } from 'zod';
import { formStrings } from '@/lib/forms';
import { CUSTOMER_TAGS, type CustomerTag } from '@/lib/reservations/codes';
import { normalizePhoneE164 } from '@/lib/reservations/phone';

export const CUSTOMER_NAME_MAX = 120;
export const CUSTOMER_NOTES_MAX = 500;

/** Controles (Cc), mitades de par suplente sueltas (Cs) y marcas de dirección (podrían dar la vuelta al texto). */
const BAD_NAME_CHARS = /[\p{Cc}\p{Cs}‪-‮⁦-⁩]/u;
/** En las notas valen además el salto de línea y el tabulador. */
const hasBadNotesChar = (v: string) => /[\p{Cc}\p{Cs}]/u.test(v.replace(/[\n\t]/g, ''));

/** Lo que llega del formulario de la ficha (los campos que falten llegan como ''). */
export function readCustomerForm(fd: FormData) {
  return {
    ...formStrings(fd, ['name', 'phone', 'email', 'notes']),
    tags: fd.getAll('tags').filter((v): v is string => typeof v === 'string'),
  };
}

/** Ficha del cliente: lo mismo que comprueba public.update_customer, con mensajes junto a cada campo. */
export const customerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Escribe su nombre.')
    .max(CUSTOMER_NAME_MAX, `El nombre puede tener como mucho ${CUSTOMER_NAME_MAX} caracteres.`)
    .refine((v) => !BAD_NAME_CHARS.test(v) && /[\p{L}\p{N}]/u.test(v), 'El nombre lleva caracteres que no valen.'),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === '') return null;
      const phone = normalizePhoneE164(v);
      if (!phone) {
        ctx.addIssue({ code: 'custom', message: 'Ese teléfono no parece correcto. Si es de fuera, empieza por + y el prefijo.' });
        return z.NEVER;
      }
      return phone;
    }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v, ctx) => {
      if (v === '') return null;
      if (v.length > 254 || !z.email().safeParse(v).success) {
        ctx.addIssue({ code: 'custom', message: 'Ese email no parece correcto.' });
        return z.NEVER;
      }
      return v;
    }),
  // Los navegadores mandan los saltos de línea de un textarea como \r\n: se dejan en \n.
  notes: z
    .string()
    .transform((v) => v.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z
        .string()
        .max(CUSTOMER_NOTES_MAX, `Como mucho ${CUSTOMER_NOTES_MAX} caracteres.`)
        .refine((v) => !hasBadNotesChar(v), 'Las notas llevan caracteres que no valen.'),
    )
    .transform((v) => (v === '' ? null : v)),
  tags: z.array(z.string()).transform((v, ctx): CustomerTag[] => {
    if (v.some((t) => !(CUSTOMER_TAGS as readonly string[]).includes(t))) {
      ctx.addIssue({ code: 'custom', message: 'Elige las etiquetas de la lista.' });
      return z.NEVER;
    }
    return CUSTOMER_TAGS.filter((t) => v.includes(t));
  }),
});

export type CustomerFormData = z.output<typeof customerFormSchema>;
