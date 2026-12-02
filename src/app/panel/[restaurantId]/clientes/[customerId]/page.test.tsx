import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { CustomerDetail, CustomerReservation } from '@/lib/customers/rows';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/actions/customers', () => ({ updateCustomer: vi.fn(), revokeMarketing: vi.fn(), anonymizeCustomer: vi.fn() }));

const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const V = '33333333-3333-4333-8333-333333333333';
const A = '44444444-4444-4444-8444-444444444444';

let ctx: PanelContext;
let customer: CustomerDetail | null;
let history: CustomerReservation[];
let active: CustomerReservation[];
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  HISTORY_LIMIT: 100,
  getCustomer: vi.fn(async () => customer),
  getCustomerReservations: vi.fn(async () => ({ items: history, total: history.length })),
  getActiveReservations: vi.fn(async () => active),
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: CustomerPage } = await import('./page');

const context = (role: PanelContext['role'], readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly,
});

const ANA: CustomerDetail = {
  id: C,
  name: 'Ana Núñez',
  phone: '+34612345678',
  email: 'ana@example.com',
  notes: 'Mesa del fondo',
  tags: ['vip'],
  visitsCount: 3,
  noShowCount: 1,
  cancelCount: 0,
  lastVisitMs: Date.parse('2026-10-24T20:00:00Z'),
  marketingOptIn: true,
  marketingOptInMs: Date.parse('2025-01-15T11:00:00Z'),
  anonymizedMs: null,
  createdMs: Date.parse('2025-01-15T11:00:00Z'),
};

const ANONYMIZED: CustomerDetail = {
  ...ANA,
  name: 'Cliente anonimizado',
  phone: null,
  email: null,
  notes: null,
  tags: [],
  marketingOptIn: false,
  marketingOptInMs: null,
  anonymizedMs: Date.parse('2026-12-01T10:00:00Z'),
};

async function render(sp: Record<string, string> = {}, id = C) {
  return renderToStaticMarkup(await CustomerPage({ params: Promise.resolve({ restaurantId: R, customerId: id }), searchParams: Promise.resolve(sp) }));
}

beforeEach(() => {
  ctx = context('admin');
  customer = { ...ANA };
  history = [{ id: V, startMs: Date.parse('2026-10-24T20:00:00Z'), partySize: 2, status: 'completed', source: 'online' }];
  active = [];
});

describe('ficha del cliente', () => {
  it('pide customers.view; 404 si el id no es un uuid o el cliente no es del restaurante', async () => {
    await render();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.view');
    await expect(render({}, 'registro')).rejects.toThrow('NEXT_NOT_FOUND');
    customer = null;
    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('formulario con sus datos (los tres roles), el aviso junto a las notas y el resumen', async () => {
    for (const role of ['admin', 'manager', 'staff'] as const) {
      ctx = context(role);
      const html = await render();
      expect(html, role).toContain('<h1 class="text-3xl font-extrabold tracking-tight">Ana Núñez</h1>');
      expect(html, role).toContain('value="612 34 56 78"');
      expect(html, role).toContain('El cliente puede pedir ver estas notas.');
      expect(html, role).toContain('>Mesa del fondo</textarea>');
      expect(html, role).toContain('Guardar cambios');
      expect(html, role).toContain('Cliente desde el 15/01/2025');
    }
  });

  it('historial: fecha y hora local, personas, estado con texto, origen y enlace a la reserva', async () => {
    const html = await render();
    expect(html).toContain('24/10/2026 22:00');
    expect(html).toContain('Finalizada');
    expect(html).toContain('Online');
    expect(html).toContain(`href="/panel/${R}/reservas/${V}"`);
    expect(html).toContain('aria-label="Ver la reserva del 24/10/2026 22:00"');
  });

  it('FByte en soporte: ve los datos, pero sin formulario', async () => {
    ctx = context('admin', true);
    const html = await render();
    expect(html).not.toContain('Guardar cambios');
    expect(html).toContain('ana@example.com');
    expect(html).toContain('Mesa del fondo');
    expect(html).toContain('El cliente puede pedir ver estas notas.');
  });

  it('anonimizada: solo lectura, con la fecha en que se borraron los datos', async () => {
    customer = { ...ANONYMIZED };
    const html = await render();
    expect(html).toContain('Datos borrados el 01/12/2026');
    expect(html).not.toContain('Guardar cambios');
  });

  it('aviso si no se pudo preparar el PDF de sus datos', async () => {
    expect(await render({ aviso: 'error-descarga' })).toContain('No hemos podido preparar el PDF.');
  });

  it('consentimiento comercial: «Sí, desde el …» y «Quitar consentimiento» para los tres roles; en soporte o anonimizada, sin botón', async () => {
    for (const role of ['admin', 'manager', 'staff'] as const) {
      ctx = context(role);
      const html = await render();
      expect(html, role).toContain('Sí, desde el 15/01/2025 12:00. Sale en la exportación a CSV.');
      expect(html, role).toContain('>Quitar consentimiento</button>');
    }
    ctx = context('admin', true);
    expect(await render()).not.toContain('Quitar consentimiento');
    ctx = context('admin');
    customer = { ...ANONYMIZED };
    const html = await render();
    expect(html).toContain('No. No sale en la exportación a CSV.');
    expect(html).not.toContain('Quitar consentimiento');
  });

  it('el Administrador descarga sus datos (formulario POST) y los borra; Encargado y Sala no ven esa sección', async () => {
    let html = await render();
    expect(html).toContain(`action="/panel/${R}/clientes/${C}/datos"`);
    expect(html).toContain('>Descargar sus datos (PDF)</button>');
    expect(html).toContain('>Borrar sus datos</button>');
    for (const role of ['manager', 'staff'] as const) {
      ctx = context(role);
      html = await render();
      expect(html, role).not.toContain('Descargar sus datos');
      expect(html, role).not.toContain('Borrar sus datos');
    }
  });

  it('con reservas por delante, las lista con su enlace en vez del botón de borrar', async () => {
    active = [{ id: A, startMs: Date.now() + 2 * 86_400_000, partySize: 4, status: 'confirmed', source: 'phone' }];
    const html = await render();
    expect(html).toContain('Antes de borrar sus datos, cancela sus reservas pendientes, confirmadas o en mesa:');
    // Id distinto del del historial: el enlace tiene que venir de la lista de reservas que bloquean.
    expect(html).toContain(`href="/panel/${R}/reservas/${A}"`);
    expect(html).toContain('4 personas · Confirmada');
    expect(html).not.toContain('>Borrar sus datos</button>');
  });

  it('FByte en soporte no descarga ni borra; una ficha anonimizada no se descarga y dice cuándo se borró', async () => {
    ctx = context('admin', true);
    let html = await render();
    expect(html).not.toContain('Descargar sus datos');
    expect(html).not.toContain('Borrar sus datos');
    ctx = context('admin');
    customer = { ...ANONYMIZED };
    html = await render();
    expect(html).not.toContain('Descargar sus datos');
    expect(html).not.toContain('>Borrar sus datos</button>');
    expect(html).toContain('Datos borrados el 01/12/2026.');
  });
});
