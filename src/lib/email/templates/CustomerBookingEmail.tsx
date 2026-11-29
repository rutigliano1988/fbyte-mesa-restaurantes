import { Body, Button, Container, Head, Heading, Hr, Html, Img, Link, Preview, Section, Text } from '@react-email/components';
import { BRAND } from '@/config/brand';
import { capitalize, formatLongDate } from '@/lib/booking/format';
import { publicAccentTheme } from '@/lib/color';
import type { CustomerEmailKind } from '@/lib/email/outbox-rules';
import { getBookingMessages } from '@/lib/i18n/booking';
import type { Locale } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import type { ReservationStatus } from '@/lib/reservations/codes';
import { formatTime } from '@/lib/reservations/time';
import { formatPhone } from '@/lib/spain';

export type CustomerEmailProps = {
  kind: CustomerEmailKind;
  locale: Locale;
  restaurant: {
    name: string;
    accentColor: string;
    logoUrl: string | null;
    address: string | null;
    phone: string | null;
    directionsUrl: string | null;
  };
  reservation: {
    customerName: string | null;
    status: ReservationStatus;
    startMs: number;
    partySize: number;
    zoneName: string | null;
    notes: string | null;
    timeZone: string;
  };
  /** Enlace para ver, cambiar o cancelar (null si no se pudo generar). */
  manageUrl: string | null;
  /** Va con el .ics adjunto. */
  withCalendar: boolean;
};

export function customerEmailSubject(kind: CustomerEmailKind, locale: Locale, restaurantName: string): string {
  return getBookingMessages(locale).emails.subject[kind](restaurantName.replace(/\p{Cc}/gu, ' '));
}

const text = { fontSize: 16, lineHeight: '24px', margin: '0 0 12px' };
const small = { fontSize: 13, lineHeight: '20px', color: '#525252', margin: '0 0 8px' };
const label = { fontSize: 13, color: '#525252', margin: 0 };
const value = { fontSize: 16, fontWeight: 700, margin: '0 0 10px' };

/** Email al comensal, en el idioma de su reserva y con la marca del restaurante. */
export function CustomerBookingEmail({ kind, locale, restaurant, reservation, manageUrl, withCalendar }: CustomerEmailProps) {
  const m = getBookingMessages(locale);
  const pub = getMessages(locale);
  const theme = publicAccentTheme(restaurant.accentColor);
  const date = capitalize(formatLongDate(reservation.startMs, locale, reservation.timeZone));
  const time = formatTime(reservation.startMs, reservation.timeZone);
  const active = reservation.status === 'pending' || reservation.status === 'confirmed';
  const details: [string, string][] = [
    ...(reservation.customerName ? [[m.detailName, reservation.customerName] as [string, string]] : []),
    [m.detailDate, date],
    [m.detailTime, time],
    [m.detailParty, m.partyOption(reservation.partySize)],
    ...(reservation.zoneName ? [[m.detailZone, reservation.zoneName] as [string, string]] : []),
    ...(reservation.notes ? [[m.detailNotes, reservation.notes] as [string, string]] : []),
  ];
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{`${m.emails.heading[kind]} · ${restaurant.name} · ${date} · ${time}`}</Preview>
      <Body style={{ backgroundColor: '#F5F5F5', color: '#171717', fontFamily: 'Arial, Helvetica, sans-serif' }}>
        <Container style={{ maxWidth: 560, margin: '0 auto', padding: '24px', backgroundColor: '#FFFFFF' }}>
          <Section style={{ borderTop: `6px solid ${theme.accent}`, paddingTop: 16 }}>
            {restaurant.logoUrl && <Img src={restaurant.logoUrl} alt={pub.logoAlt(restaurant.name)} height={64} style={{ height: 64, width: 'auto', maxWidth: '100%' }} />}
            <Text style={{ fontSize: 18, fontWeight: 700, margin: '8px 0 0' }}>{restaurant.name}</Text>
          </Section>
          <Heading as="h1" style={{ fontSize: 26, lineHeight: '32px', margin: '20px 0 12px', color: theme.accentText }}>
            {m.emails.heading[kind]}
          </Heading>
          <Text style={text}>{m.emails.intro[kind]}</Text>
          {kind === 'customer_modified' && reservation.status === 'pending' && <Text style={text}>{m.emails.stillPending}</Text>}
          <Section style={{ margin: '16px 0', padding: '16px', border: '1px solid #E5E5E5', borderRadius: 8 }}>
            {details.map(([k, v]) => (
              <div key={k}>
                <Text style={label}>{k}</Text>
                <Text style={value}>{v}</Text>
              </div>
            ))}
          </Section>
          {manageUrl && active && (
            <Section style={{ margin: '24px 0' }}>
              <Button
                href={manageUrl}
                style={{ backgroundColor: theme.accent, color: theme.onAccent, padding: '14px 24px', borderRadius: 8, fontWeight: 700 }}
              >
                {m.emails.manage}
              </Button>
            </Section>
          )}
          {restaurant.directionsUrl && (
            <Text style={text}>
              <Link href={restaurant.directionsUrl} style={{ color: theme.accentText, fontWeight: 700 }}>
                {m.emails.directions}
              </Link>
              {restaurant.address && ` · ${restaurant.address}`}
            </Text>
          )}
          {restaurant.phone && (
            <Text style={text}>
              <Link href={`tel:${restaurant.phone}`} style={{ color: theme.accentText }}>
                {m.emails.callUs(formatPhone(restaurant.phone))}
              </Link>
            </Text>
          )}
          {withCalendar && <Text style={small}>{m.emails.calendarNote}</Text>}
          {manageUrl && active && <Text style={{ ...small, wordBreak: 'break-all' }}>{manageUrl}</Text>}
          <Hr style={{ borderColor: '#E5E5E5', margin: '24px 0 12px' }} />
          <Text style={{ ...small, fontSize: 12 }}>{pub.poweredBy(BRAND.productName, BRAND.company)}</Text>
        </Container>
      </Body>
    </Html>
  );
}
