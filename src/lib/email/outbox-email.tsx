import type { ReactElement } from 'react';
import { getBookingMessages } from '@/lib/i18n/booking';
import { directionsUrl, fullAddress } from '@/lib/public/format';
import { buildIcs, icsSequence } from './ics';
import type { OutboxEmailData } from './outbox-data';
import { isCustomerKind, type CustomerEmailKind, type RestaurantEmailKind } from './outbox-rules';
import type { EmailAttachment } from './send';
import { CustomerBookingEmail, customerEmailSubject } from './templates/CustomerBookingEmail';
import { RestaurantBookingEmail, restaurantEmailSubject } from './templates/RestaurantBookingEmail';

/** Tipos que llevan reserva.ics. */
const WITH_CALENDAR: readonly CustomerEmailKind[] = ['customer_confirmed', 'customer_modified', 'customer_reminder'];

export type BuiltEmail = { to: string; subject: string; react: ReactElement; replyTo?: string; attachments?: EmailAttachment[] };

/**
 * Email listo para enviar a partir de los datos actuales de la cola. Al comensal: en su idioma, con el enlace (si se
 * pudo generar) y el .ics; reply-to, el restaurante. Al restaurante: en castellano, con el botón al panel y el
 * contacto de la reserva (lo que escribió el comensal; si no, el de la ficha); reply-to, ese email (para contestarle
 * directamente).
 */
export function buildOutboxEmail(
  data: OutboxEmailData & { to: string },
  ctx: { site: string; manageUrl: string | null; mediaUrl: (path: string) => string; nowMs: number },
): BuiltEmail {
  const { reservation: v, restaurant: r } = data;
  const address = fullAddress(r);
  if (!isCustomerKind(data.kind)) {
    const kind = data.kind as RestaurantEmailKind;
    const props = {
      kind,
      restaurantName: r.name,
      panelUrl: `${ctx.site}/panel/${r.id}/reservas/${v.id}`,
      reservation: { status: v.status, startMs: v.startMs, partySize: v.partySize, zoneName: data.zoneName, notes: v.notes, locale: v.locale, timeZone: r.timezone },
      customer: data.customer && { id: '', ...data.customer, email: v.contactEmail, phone: v.contactPhone },
    };
    return {
      to: data.to,
      subject: restaurantEmailSubject(props),
      react: <RestaurantBookingEmail {...props} />,
      replyTo: v.contactEmail ?? undefined,
    };
  }
  const kind = data.kind;
  const withCalendar = WITH_CALENDAR.includes(kind);
  const m = getBookingMessages(v.locale);
  const attachments = withCalendar
    ? [
        {
          filename: 'reserva.ics',
          contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
          // En bytes: un string llegaría a Resend sin codificar y su API lo leería como base64.
          content: Buffer.from(
            buildIcs({
              uid: v.id,
              startMs: v.startMs,
              endMs: v.endMs,
              nowMs: ctx.nowMs,
              sequence: icsSequence(v.updatedMs),
              summary: m.emails.icsTitle(r.name),
              location: address,
              description: ctx.manageUrl ? `${m.emails.manage}: ${ctx.manageUrl}` : null,
              url: ctx.manageUrl,
            }),
            'utf8',
          ),
        },
      ]
    : undefined;
  return {
    to: data.to,
    subject: customerEmailSubject(kind, v.locale, r.name),
    react: (
      <CustomerBookingEmail
        kind={kind}
        locale={v.locale}
        restaurant={{
          name: r.name,
          accentColor: r.accentColor,
          logoUrl: r.logoPath ? ctx.mediaUrl(r.logoPath) : null,
          address,
          phone: r.phone,
          directionsUrl: address ? directionsUrl(address) : null,
        }}
        reservation={{
          customerName: data.customer?.name ?? null,
          status: v.status,
          startMs: v.startMs,
          partySize: v.partySize,
          zoneName: data.zoneName,
          notes: v.notes,
          timeZone: r.timezone,
        }}
        manageUrl={ctx.manageUrl}
        withCalendar={withCalendar}
      />
    ),
    replyTo: r.contactEmail ?? r.notificationEmail ?? undefined,
    attachments,
  };
}
