import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock('@/lib/actions/reservations', () => ({ createPhoneReservation: vi.fn(), lookupCustomer: vi.fn(), updateReservation: vi.fn() }));

const { ReservationForm } = await import('./ReservationForm');

describe('formulario de reserva (marcado inicial)', () => {
  it('las regiones que se anuncian nunca se ocultan con display:none: vacías, sr-only', () => {
    const html = renderToStaticMarkup(
      <ReservationForm
        mode="create"
        restaurantId="r1"
        date="2030-06-14"
        path="/panel/r1/reservas/nueva"
        timeZone="Europe/Madrid"
        services={[]}
        tables={[]}
        occupancy={[]}
        blocks={[]}
        settings={{ defaultDurationMin: 90, durationRules: [] }}
        initial={{ time: '21:00', partySize: 2, durationMin: null, tableMode: 'auto', tableIds: [], notes: '', internalNotes: '' }}
      />,
    );
    expect(html).not.toContain('empty:hidden');
    expect(html).toContain('<p class="text-sm text-muted empty:sr-only" role="status"></p>');
    // Sin mesas no hay hueco: el aviso ya está dentro de su región.
    expect(html).toContain('<div role="status" class="empty:sr-only"><p');
  });
});
