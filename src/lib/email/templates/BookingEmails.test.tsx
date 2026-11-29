import { render } from '@react-email/components';
import { describe, expect, it } from 'vitest';
import { EMAIL_KINDS, isCustomerKind, type CustomerEmailKind, type RestaurantEmailKind } from '@/lib/email/outbox-rules';
import { getBookingMessages } from '@/lib/i18n/booking';
import { LOCALES } from '@/lib/i18n/locales';
import { CustomerBookingEmail, customerEmailSubject, type CustomerEmailProps } from './CustomerBookingEmail';
import { RestaurantBookingEmail, restaurantEmailSubject, type RestaurantEmailProps } from './RestaurantBookingEmail';

const START = Date.parse('2030-06-14T19:00:00Z');
const customerKinds = EMAIL_KINDS.filter(isCustomerKind) as CustomerEmailKind[];
const restaurantKinds = EMAIL_KINDS.filter((k) => !isCustomerKind(k)) as RestaurantEmailKind[];

const customerProps = (kind: CustomerEmailKind, locale: (typeof LOCALES)[number]): CustomerEmailProps => ({
  kind,
  locale,
  restaurant: {
    name: 'La Taberna',
    accentColor: '#17317F',
    logoUrl: 'https://cdn.test/logo.webp',
    address: 'Calle Mayor 1, 28013 Madrid',
    phone: '910000000',
    directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=Calle%20Mayor%201',
  },
  reservation: {
    customerName: 'Ana García',
    status: kind === 'customer_pending' ? 'pending' : kind === 'customer_cancelled' ? 'cancelled_customer' : kind === 'customer_rejected' ? 'rejected' : 'confirmed',
    startMs: START,
    partySize: 2,
    zoneName: 'Terraza',
    notes: 'Trona',
    timeZone: 'Europe/Madrid',
  },
  manageUrl: 'https://mesa.test/la-taberna/reserva/TOKEN?lang=es',
  withCalendar: kind === 'customer_confirmed',
});

describe('emails al comensal', () => {
  it('se pintan en los seis idiomas y en los seis tipos, con asunto, datos, enlaces y pie', async () => {
    for (const locale of LOCALES) {
      const m = getBookingMessages(locale);
      for (const kind of customerKinds) {
        const props = customerProps(kind, locale);
        const html = await render(<CustomerBookingEmail {...props} />);
        const where = `${locale} ${kind}`;
        expect(customerEmailSubject(kind, locale, 'La Taberna'), where).toContain('La Taberna');
        expect(html, where).toContain(`lang="${locale}"`);
        expect(html, where).toContain(m.emails.heading[kind]);
        expect(html, where).toContain('21:00');
        expect(html, where).toContain('Terraza');
        expect(html, where).toContain('https://www.google.com/maps/dir/');
        expect(html, where).toContain('tel:910000000');
        expect(html, where).toContain('FByte Solutions');
        const active = props.reservation.status === 'pending' || props.reservation.status === 'confirmed';
        expect(html.includes('https://mesa.test/la-taberna/reserva/TOKEN?lang=es'), where).toBe(active);
      }
    }
  });

  it('en castellano: «Gestionar mi reserva», «Cómo llegar» y el aviso del calendario solo si lleva .ics', async () => {
    const html = await render(<CustomerBookingEmail {...customerProps('customer_confirmed', 'es')} />);
    expect(html).toContain('Gestionar mi reserva');
    expect(html).toContain('Cómo llegar');
    expect(html).toContain('Viernes, 14 de junio de 2030');
    expect(html).toContain('Te adjuntamos la reserva');
    const cancelled = await render(<CustomerBookingEmail {...customerProps('customer_cancelled', 'es')} />);
    expect(cancelled).not.toContain('Te adjuntamos la reserva');
  });

  it('el logo fija solo la altura (sin width="64", que se deforma en Gmail y Outlook)', async () => {
    const html = await render(<CustomerBookingEmail {...customerProps('customer_confirmed', 'es')} />);
    const logo = /<img[^>]*logo\.webp[^>]*>/.exec(html)?.[0] ?? '';
    expect(logo).toContain('height="64"');
    expect(logo).not.toContain('width="64"');
    expect(logo).not.toContain('object-fit');
    expect(logo).toContain('width:auto');
  });

  it('el enlace en texto se parte si no cabe', async () => {
    const html = await render(<CustomerBookingEmail {...customerProps('customer_confirmed', 'es')} />);
    expect(html).toMatch(/word-break:break-all[^>]*>https:\/\/mesa\.test\/la-taberna\/reserva\/TOKEN/);
  });

  it('los caracteres de control del nombre del restaurante no llegan al asunto', () => {
    const subject = customerEmailSubject('customer_confirmed', 'es', 'La\nTaberna\r\nBcc: x');
    expect(subject).not.toMatch(/[\p{Cc}]/u);
    expect(subject).toContain('La Taberna');
  });

  it('escapa el HTML del nombre, de las notas y del restaurante', async () => {
    const props = customerProps('customer_confirmed', 'es');
    const html = await render(
      <CustomerBookingEmail
        {...props}
        restaurant={{ ...props.restaurant, name: '<script>alert(1)</script>' }}
        reservation={{ ...props.reservation, customerName: '<b>x</b>', notes: '<script>x</script>' }}
      />,
    );
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;');
  });

  it('con un acento naranja el botón lleva texto ink, nunca blanco', async () => {
    const props = customerProps('customer_confirmed', 'es');
    const html = await render(<CustomerBookingEmail {...props} restaurant={{ ...props.restaurant, accentColor: '#FF7A1A' }} />);
    const button = /<a[^>]*>(?:(?!<\/a>)[\s\S])*Gestionar mi reserva/.exec(html)?.[0] ?? '';
    expect(button).toContain('background-color:#FF7A1A');
    expect(button).toContain('color:#0A1330');
    expect(button.toLowerCase()).not.toContain('color:#ffffff');
  });

  it('sin enlace de gestión, sin logo y sin direcciones no salen esos bloques', async () => {
    const props = customerProps('customer_confirmed', 'es');
    const html = await render(
      <CustomerBookingEmail {...props} manageUrl={null} restaurant={{ ...props.restaurant, logoUrl: null, directionsUrl: null }} />,
    );
    expect(html).not.toContain('Gestionar mi reserva');
    expect(html).not.toContain('/reserva/TOKEN');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('Cómo llegar');
  });

  it('una modificación que queda pendiente lo dice', async () => {
    const props = customerProps('customer_modified', 'es');
    const html = await render(<CustomerBookingEmail {...props} reservation={{ ...props.reservation, status: 'pending' }} />);
    expect(html).toContain('Queda pendiente de que el restaurante la confirme.');
  });
});

describe('avisos al restaurante', () => {
  const props = (kind: RestaurantEmailKind): RestaurantEmailProps => ({
    kind,
    restaurantName: 'La Taberna',
    panelUrl: 'https://mesa.test/panel/r1/reservas/res1',
    reservation: { status: 'confirmed', startMs: START, partySize: 2, zoneName: null, notes: 'Trona', locale: 'en', timeZone: 'Europe/Madrid' },
    customer: { id: 'c1', name: 'Ana García', phone: '+34612345678', email: 'ana@example.com', tags: ['vip'], visitsCount: 0, noShowCount: 2, cancelCount: 0 },
  });

  it('en castellano, con los datos, los avisos del cliente y el botón al panel', async () => {
    for (const kind of restaurantKinds) {
      const html = await render(<RestaurantBookingEmail {...props(kind)} />);
      expect(html, kind).toContain('lang="es"');
      expect(html, kind).toContain('Ana García');
      expect(html, kind).toContain('612 34 56 78');
      expect(html, kind).toContain('2 no-shows');
      expect(html, kind).toContain('Inglés');
      expect(html, kind).toContain('Sin mesa asignada');
      expect(html, kind).toContain('https://mesa.test/panel/r1/reservas/res1');
      expect(html, kind).toContain('Abrir en el panel');
    }
    expect(restaurantEmailSubject(props('restaurant_new'))).toBe('Nueva reserva online: Ana García, viernes, 14 de junio a las 21:00 (2 personas)');
    expect(restaurantEmailSubject(props('restaurant_cancelled'))).toMatch(/^El cliente ha cancelado su reserva: Ana García/);
  });

  it('el asunto no lleva caracteres de control ni «Viernes» en mayúscula', () => {
    const p = props('restaurant_new');
    const subject = restaurantEmailSubject({ ...p, customer: { ...p.customer!, name: 'Ana\nBcc: x' } });
    expect(subject).not.toMatch(/[\p{Cc}]/u);
    expect(subject).toContain('Ana Bcc: x, viernes,');
  });

  it('escapa el HTML del cliente y de las notas', async () => {
    const p = props('restaurant_new');
    const html = await render(
      <RestaurantBookingEmail {...p} reservation={{ ...p.reservation, notes: '<script>x</script>' }} customer={{ ...p.customer!, name: '<b>x</b>' }} />,
    );
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
