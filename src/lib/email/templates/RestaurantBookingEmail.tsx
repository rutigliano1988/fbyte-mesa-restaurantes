import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components';
import { BRAND } from '@/config/brand';
import { capitalize, formatLongDate } from '@/lib/booking/format';
import type { RestaurantEmailKind } from '@/lib/email/outbox-rules';
import { LOCALE_LABELS_ES, type Locale } from '@/lib/i18n/locales';
import { STATUS_LABELS_ES, type ReservationStatus } from '@/lib/reservations/codes';
import { customerWarnings, type CustomerSummary } from '@/lib/reservations/customers';
import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { formatTime } from '@/lib/reservations/time';

export type RestaurantEmailProps = {
  kind: RestaurantEmailKind;
  restaurantName: string;
  panelUrl: string;
  reservation: {
    status: ReservationStatus;
    startMs: number;
    partySize: number;
    zoneName: string | null;
    notes: string | null;
    locale: Locale;
    timeZone: string;
  };
  /** Ficha del cliente (nombre y avisos) con el teléfono y el email del contacto de la reserva (los pone buildOutboxEmail). */
  customer: CustomerSummary | null;
};

const HEADINGS: Record<RestaurantEmailKind, string> = {
  restaurant_new: 'Nueva reserva online',
  restaurant_request: 'Reserva pendiente de confirmar',
  restaurant_modified: 'El cliente ha cambiado su reserva',
  restaurant_cancelled: 'El cliente ha cancelado su reserva',
};

const INTROS: Record<RestaurantEmailKind, string> = {
  restaurant_new: 'Ha entrado una reserva desde tu web. Ya está confirmada y con mesa.',
  restaurant_request: 'Ha entrado una reserva desde tu web que tienes que confirmar o rechazar. Si es un grupo, asígnale mesa antes.',
  restaurant_modified: 'El cliente ha cambiado su reserva desde el enlace de su email. Así queda:',
  restaurant_cancelled: 'El cliente ha cancelado su reserva desde el enlace de su email. La mesa vuelve a estar libre.',
};

function when(r: RestaurantEmailProps['reservation'], capitalized = true): string {
  const day = formatLongDate(r.startMs, 'es', r.timeZone, false);
  return `${capitalized ? capitalize(day) : day} a las ${formatTime(r.startMs, r.timeZone)}`;
}

/** «Nueva reserva online: Ana García, viernes, 14 de junio a las 21:00 (2 personas)». */
export function restaurantEmailSubject(p: Pick<RestaurantEmailProps, 'kind' | 'reservation' | 'customer'>): string {
  const who = (p.customer?.name ?? 'Sin nombre').replace(/\p{Cc}/gu, ' ');
  const party = p.reservation.partySize === 1 ? '1 persona' : `${p.reservation.partySize} personas`;
  return `${HEADINGS[p.kind]}: ${who}, ${when(p.reservation, false)} (${party})`;
}

const text = { fontSize: 16, lineHeight: '24px', margin: '0 0 12px' };
const label = { fontSize: 13, color: '#3A4157', margin: 0 };
const value = { fontSize: 16, fontWeight: 700, margin: '0 0 10px' };

/** Aviso al restaurante, en castellano y con la identidad FByte. */
export function RestaurantBookingEmail({ kind, restaurantName, panelUrl, reservation, customer }: RestaurantEmailProps) {
  const rows: [string, string][] = [
    ['Cliente', customer?.name ?? 'Sin nombre'],
    ...(customer?.phone ? [['Teléfono', formatPhoneDisplay(customer.phone)] as [string, string]] : []),
    ...(customer?.email ? [['Email', customer.email] as [string, string]] : []),
    ['Cuándo', when(reservation)],
    ['Personas', String(reservation.partySize)],
    ['Zona', reservation.zoneName ?? 'Sin mesa asignada'],
    ['Estado', STATUS_LABELS_ES[reservation.status]],
    ['Idioma', LOCALE_LABELS_ES[reservation.locale]],
    ...(reservation.notes ? [['Notas del cliente', reservation.notes] as [string, string]] : []),
  ];
  const warnings = customer ? customerWarnings(customer) : [];
  return (
    <Html lang="es">
      <Head />
      <Preview>{restaurantEmailSubject({ kind, reservation, customer })}</Preview>
      <Body style={{ backgroundColor: '#F8F5EF', color: '#0A1330', fontFamily: 'Archivo, Arial, sans-serif' }}>
        <Container style={{ maxWidth: 560, margin: '0 auto', padding: '32px 24px' }}>
          <Text style={{ fontSize: 20, fontWeight: 900, margin: 0 }}>{BRAND.productName}</Text>
          <Text style={{ fontSize: 14, color: '#3A4157', margin: '4px 0 0' }}>{restaurantName}</Text>
          <Heading as="h1" style={{ fontSize: 26, lineHeight: '30px', margin: '24px 0 12px' }}>
            {HEADINGS[kind]}
          </Heading>
          <Text style={text}>{INTROS[kind]}</Text>
          <Section style={{ margin: '16px 0', padding: '16px', backgroundColor: '#FFFFFF', border: '2px solid #0A1330', borderRadius: 6 }}>
            {rows.map(([k, v]) => (
              <div key={k}>
                <Text style={label}>{k}</Text>
                <Text style={value}>{v}</Text>
              </div>
            ))}
            {warnings.length > 0 && (
              <>
                <Text style={label}>Avisos del cliente</Text>
                <Text style={value}>{warnings.map((w) => w.text).join(' · ')}</Text>
              </>
            )}
          </Section>
          <Section style={{ margin: '24px 0' }}>
            <Button href={panelUrl} style={{ backgroundColor: '#FF7A1A', color: '#0A1330', padding: '14px 24px', borderRadius: 6, fontWeight: 700 }}>
              Abrir en el panel
            </Button>
          </Section>
          <Text style={{ fontSize: 13, color: '#3A4157', lineHeight: '20px' }}>
            Puedes apagar estos avisos o cambiar el email que los recibe en Reservas → Ajustes.
          </Text>
          <Text style={{ fontSize: 12, color: '#3A4157', marginTop: 32 }}>
            {BRAND.productName} · un producto de {BRAND.company}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
