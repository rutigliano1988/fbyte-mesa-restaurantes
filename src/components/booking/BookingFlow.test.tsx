import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getBookingMessages } from '@/lib/i18n/booking';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@/lib/actions/booking', () => ({ loadSlots: vi.fn(), createOnlineBooking: vi.fn(), modifyOnlineBooking: vi.fn(), cancelOnlineBooking: vi.fn() }));
vi.mock('@/lib/public/data', () => ({ mediaUrl: (p: string) => `https://media.example/${p}` }));

const { BookingFlow } = await import('./BookingFlow');
const { BookingHeader } = await import('./BookingHeader');
const { ManageNoticeProvider, ManageTitle } = await import('./ManageNotice');

const m = getBookingMessages('es');
const common = { slug: 'la-taberna', locale: 'es' as const, openDates: ['2030-06-14'], minDate: '2030-06-13', maxDate: '2030-07-13', zones: [], maxOnlineParty: 8 };

describe('flujo de reserva (marcado inicial)', () => {
  const create = renderToStaticMarkup(
    <BookingFlow {...common} mode="create" siteKey="1x00000000000000000000AA" privacy={{ holder: 'La Taberna SL', href: '/la-taberna/privacidad' }} restaurantName="La Taberna" />,
  );

  it('las regiones que se anuncian nunca se ocultan con display:none: vacías, sr-only', () => {
    expect(create).not.toContain('empty:hidden');
    // El aviso de grupos (2 personas: vacío) y los mensajes del envío.
    expect(create).toContain('<p class="sr-only" aria-live="polite"></p>');
    expect(create).toContain('<p role="alert" class="sr-only"></p>');
  });

  it('el estado de las horas, al modificar con las horas ya cargadas, vacío pero montado', () => {
    const modify = renderToStaticMarkup(
      <BookingFlow
        {...common}
        mode="modify"
        token="t"
        initial={{ partySize: 2, date: '2030-06-14', startMs: 1, zoneId: null, groups: [{ serviceKey: '1200', serviceName: 'Cena', slots: [{ minute: 1200, startMs: 1, label: '20:00', available: true }] }] }}
      />,
    );
    expect(modify).toContain('<p role="status" class="sr-only"></p>');
    expect(modify).toMatch(/aria-pressed="true"[^>]*>20:00</);
  });

  it('el enlace de privacidad avisa de que abre otra pestaña (empezando por el texto visible)', () => {
    expect(create).toContain(`>${m.privacyLink}<span class="sr-only"> (se abre en una pestaña nueva)</span></a>`);
  });
});

describe('cabecera de las páginas de reserva', () => {
  it('el logo va dentro del enlace con alt vacío: el nombre del enlace es el del restaurante', () => {
    const html = renderToStaticMarkup(<BookingHeader restaurant={{ slug: 'la-taberna', name: 'La Taberna', logoPath: 'r/logo.png' } as PublicRestaurant} locale="es" />);
    expect(html).toMatch(/<a [^>]*href="\/la-taberna\?lang=es"[^>]*>.*<img [^>]*alt=""/);
    expect(html).toContain('La Taberna</span></a>');
  });
});

describe('aviso de la página del enlace', () => {
  it('título enfocable y región de estado siempre montada (fuera de lo que desmonta router.refresh())', () => {
    const html = renderToStaticMarkup(
      <ManageNoticeProvider>
        <ManageTitle>{m.manageTitle}</ManageTitle>
      </ManageNoticeProvider>,
    );
    expect(html).toMatch(/<h1 tabindex="-1"[^>]*>Tu reserva<\/h1>/);
    expect(html).toContain('<p role="status" class="sr-only"></p>');
  });
});
