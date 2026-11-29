import { z } from 'zod';
import { LOCALES } from '@/lib/i18n/locales';
import { CUSTOMER_TAGS, RESERVATION_SOURCES, RESERVATION_STATUSES } from '@/lib/reservations/codes';
import { EMAIL_KINDS } from './outbox-rules';

const instant = z.string().transform((v, ctx) => {
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) {
    ctx.addIssue({ code: 'custom', message: 'fecha no válida' });
    return z.NEVER;
  }
  return ms;
});
const text = z.string().nullable();

/** JSON de public.outbox_email_data() → objeto de la app (instantes en ms). */
export const outboxEmailDataSchema = z
  .object({
    kind: z.enum(EMAIL_KINDS),
    to: text,
    skip: text,
    reservation: z.object({
      id: z.string(),
      status: z.enum(RESERVATION_STATUSES),
      starts_at: instant,
      ends_at: instant,
      party_size: z.number().int(),
      notes: text,
      locale: z.enum(LOCALES),
      source: z.enum(RESERVATION_SOURCES),
      updated_at: instant,
      manage_token_hash: text,
      // Contacto de la reserva (si no tiene, el de la ficha): lo resuelve la BD.
      contact_email: text,
      contact_phone: text,
    }),
    customer: z
      .object({
        name: z.string(),
        email: text,
        phone: text,
        tags: z.array(z.string()),
        visits_count: z.number().int(),
        no_show_count: z.number().int(),
        cancel_count: z.number().int(),
      })
      .nullable(),
    restaurant: z.object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      timezone: z.string(),
      accent_color: z.string(),
      logo_path: text,
      address_line: text,
      postal_code: text,
      city: text,
      phone: text,
      contact_email: text,
      notification_email: text,
    }),
    zone_name: text,
    cancel_limit_hours: z.number().int(),
  })
  .transform((d) => ({
    kind: d.kind,
    to: d.to,
    skip: d.skip,
    reservation: {
      id: d.reservation.id,
      status: d.reservation.status,
      startMs: d.reservation.starts_at,
      endMs: d.reservation.ends_at,
      partySize: d.reservation.party_size,
      notes: d.reservation.notes,
      locale: d.reservation.locale,
      source: d.reservation.source,
      updatedMs: d.reservation.updated_at,
      manageTokenHash: d.reservation.manage_token_hash,
      contactEmail: d.reservation.contact_email,
      contactPhone: d.reservation.contact_phone,
    },
    customer: d.customer && {
      name: d.customer.name,
      email: d.customer.email,
      phone: d.customer.phone,
      tags: CUSTOMER_TAGS.filter((t) => d.customer?.tags.includes(t)),
      visitsCount: d.customer.visits_count,
      noShowCount: d.customer.no_show_count,
      cancelCount: d.customer.cancel_count,
    },
    restaurant: {
      id: d.restaurant.id,
      slug: d.restaurant.slug,
      name: d.restaurant.name,
      timezone: d.restaurant.timezone,
      accentColor: d.restaurant.accent_color,
      logoPath: d.restaurant.logo_path,
      addressLine: d.restaurant.address_line,
      postalCode: d.restaurant.postal_code,
      city: d.restaurant.city,
      phone: d.restaurant.phone,
      contactEmail: d.restaurant.contact_email,
      notificationEmail: d.restaurant.notification_email,
    },
    zoneName: d.zone_name,
  }));

export type OutboxEmailData = z.output<typeof outboxEmailDataSchema>;
