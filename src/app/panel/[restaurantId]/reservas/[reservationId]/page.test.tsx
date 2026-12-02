import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { PanelReservation } from '@/lib/reservations/rows';

vi.mock('server-only', () => ({}));
// Piezas cliente o ajenas al enlace del cliente: dobles vacíos.
vi.mock('@/components/reservations/ReservationActions', () => ({ ReservationActions: () => null }));
vi.mock('@/components/reservations/ReservationsNav', () => ({ ReservationsNav: () => null }));
vi.mock('@/components/reservations/ReservationEmails', () => ({ ReservationEmails: () => null }));
vi.mock('@/components/reservations/ReservationForm', () => ({ ReservationForm: () => null }));
const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));

const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const V = '33333333-3333-4333-8333-333333333333';
const START = Date.parse('2026-12-02T20:00:00Z');

let ctx: PanelContext;
let reservation: PanelReservation;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/reservations/data', () => ({
  getBookingConfig: vi.fn(async () => ({
    timezone: 'Europe/Madrid',
    services: [],
    exceptions: [],
    tables: [],
    settings: {},
  })),
  getReservationStart: vi.fn(async () => START),
  getBookingDay: vi.fn(async () => ({ reservations: [reservation], occupancy: [], blocks: [] })),
  getReservationEmails: vi.fn(async () => ({ failed: false, emails: [], notifyCustomer: true })),
}));

const { default: ReservationPage } = await import('./page');

const context = (role: PanelContext['role']): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly: false,
});

const render = async () =>
  renderToStaticMarkup(await ReservationPage({ params: Promise.resolve({ restaurantId: R, reservationId: V }), searchParams: Promise.resolve({}) }));

beforeEach(() => {
  ctx = context('admin');
  reservation = {
    id: V,
    startMs: START,
    endMs: START + 5_400_000,
    partySize: 2,
    status: 'completed',
    previousStatus: null,
    source: 'phone',
    notes: null,
    internalNotes: null,
    tableIds: [],
    customer: { id: C, name: 'Ana Núñez', phone: null, email: null, tags: [], visitsCount: 3, noShowCount: 0, cancelCount: 0 },
    contactEmail: null,
    contactPhone: null,
  };
});

describe('ficha de la reserva: cliente', () => {
  it('el nombre del cliente enlaza a su ficha', async () => {
    const html = await render();
    expect(html).toMatch(new RegExp(`<a [^>]*href="/panel/${R}/clientes/${C}"[^>]*>Ana Núñez</a>`));
  });

  it('el rol sin acceso a clientes lo ve como texto, sin enlace', async () => {
    // Se simula un rol sin customers.view (hoy lo tienen los tres, pero la página lo comprueba).
    vi.resetModules();
    vi.doMock('@/lib/permissions', async (orig) => ({ ...(await orig<typeof import('@/lib/permissions')>()), can: (_r: unknown, p: string) => p !== 'customers.view' }));
    const { default: Page } = await import('./page');
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ restaurantId: R, reservationId: V }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('<strong>Ana Núñez</strong>');
    expect(html).not.toContain(`/clientes/${C}`);
    vi.doUnmock('@/lib/permissions');
  });

  it('un walk-in sin cliente no tiene sección ni enlace de cliente', async () => {
    reservation = { ...reservation, customer: null };
    const html = await render();
    expect(html).toContain('Sin nombre');
    expect(html).not.toContain('/clientes/');
  });
});
