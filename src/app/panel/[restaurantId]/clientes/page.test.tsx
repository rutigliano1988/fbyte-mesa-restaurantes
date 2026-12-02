import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { CustomerList } from '@/lib/customers/rows';

vi.mock('server-only', () => ({}));
// next/form necesita el router de Next: en la prueba, un <form> normal.
vi.mock('next/form', () => ({ default: (props: ComponentProps<'form'>) => <form {...props} /> }));

const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
let ctx: PanelContext;
let list: CustomerList;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
const searchCustomers = vi.fn(async () => list);
vi.mock('@/lib/customers/data', () => ({
  searchCustomers,
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: CustomersPage } = await import('./page');

const context = (role: PanelContext['role'], readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly,
});

const ana = {
  id: C,
  name: 'Ana Núñez',
  phone: '+34612345678',
  email: 'ana@example.com',
  tags: ['vip', 'problem'] as const,
  visitsCount: 3,
  noShowCount: 1,
  lastVisitMs: Date.parse('2026-11-30T21:30:00Z'),
  marketingOptIn: true,
  anonymized: false,
};

async function render(sp: Record<string, string> = {}) {
  return renderToStaticMarkup(await CustomersPage({ params: Promise.resolve({ restaurantId: R }), searchParams: Promise.resolve(sp) }));
}

beforeEach(() => {
  ctx = context('admin');
  list = { total: 1, customers: [{ ...ana, tags: [...ana.tags] }] };
  searchCustomers.mockClear();
});

describe('lista de clientes', () => {
  it('pide permiso customers.view y busca con lo que dice la URL', async () => {
    await render({ q: 'ana', tag: 'habitual', filtro: 'no-shows', orden: 'visitas', pagina: '2' });
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.view');
    expect(searchCustomers).toHaveBeenCalledWith(R, { q: 'ana', tag: 'regular', filter: 'no_shows', order: 'visits', page: 2 });
  });

  it('columnas: nombre con enlace a la ficha, teléfono, email, etiquetas, visitas, no-shows, última visita y consentimiento con texto', async () => {
    const html = await render();
    expect(html).toContain(`href="/panel/${R}/clientes/${C}"`);
    expect(html).toContain('>Ana Núñez</a>');
    expect(html).toContain('612 34 56 78');
    expect(html).toContain('ana@example.com');
    expect(html).toContain('<span class="sr-only">Atención: </span>Problemático');
    expect(html).toContain('30/11/2026');
    expect(html).toMatch(/✓<\/span> Sí/);
    for (const header of ['Nombre', 'Teléfono', 'Email', 'Etiquetas', 'Visitas', 'No-shows', 'Última visita', 'Consentimiento comercial']) {
      expect(html).toContain(`>${header}</th>`);
    }
    expect(html).toContain('1 cliente');
  });

  it('el Administrador ve «Exportar a CSV» (formulario POST) y el registro; Encargado y Sala, no; FByte en soporte, el registro sí pero no exporta', async () => {
    let html = await render();
    expect(html).toContain(`action="/panel/${R}/clientes/exportar"`);
    expect(html).toContain('method="post"');
    expect(html).toContain(`href="/panel/${R}/clientes/registro"`);
    for (const role of ['manager', 'staff'] as const) {
      ctx = context(role);
      html = await render();
      expect(html, role).not.toContain('Exportar a CSV');
      expect(html, role).not.toContain('/clientes/registro');
    }
    ctx = context('admin', true);
    html = await render();
    expect(html).not.toContain('Exportar a CSV');
    expect(html).toContain('/clientes/registro');
  });

  it('el formulario conserva la búsqueda y «Quitar filtros» vuelve a la lista sin ellos', async () => {
    const html = await render({ q: 'ana', filtro: 'consentimiento', orden: 'nombre' });
    expect(html).toContain('value="ana"');
    expect(html).toContain('<option value="consentimiento" selected="">Con consentimiento comercial</option>');
    expect(html).toContain(`href="/panel/${R}/clientes?orden=nombre"`);
    expect(html).toContain('>Quitar filtros</a>');
  });

  it('paginación: «Siguiente» y «Anterior» conservan la búsqueda', async () => {
    list = { total: 120, customers: [{ ...ana, tags: [] }] };
    const html = await render({ q: 'ana', pagina: '2' });
    expect(html).toContain('página 2 de 3');
    expect(html).toContain(`href="/panel/${R}/clientes?q=ana"`);
    expect(html).toContain(`href="/panel/${R}/clientes?q=ana&amp;pagina=3"`);
  });

  it('la tabla se puede desplazar con teclado: región con foco, nombre «Lista de clientes» y foco visible', async () => {
    const html = await render();
    expect(html).toMatch(/<div role="region" aria-label="Lista de clientes" tabindex="0" class="overflow-x-auto[^"]*focus-visible:outline-3[^"]*">/);
    expect(html).toContain('<caption class="sr-only">Clientes, ordenados por ');
  });

  it('página fuera de rango: título y cuerpo dicen lo mismo, con enlace a la última página', async () => {
    list = { total: 120, customers: [] };
    const html = await render({ q: 'ana', pagina: '9' });
    expect(html).not.toContain('página 9 de');
    expect(html).not.toContain('página 3 de 3');
    expect(html).not.toContain('Páginas de clientes');
    expect(html).toContain('La página 9 no existe: solo hay 3.');
    expect(html).not.toContain('No hay más clientes en esta página');
    expect(html).toContain(`href="/panel/${R}/clientes?q=ana&amp;pagina=3"`);
    expect(html).toContain('Ir a la última página');
  });

  it('vacía: sin clientes, o sin resultados para esa búsqueda; y el aviso si falló la exportación', async () => {
    list = { total: 0, customers: [] };
    expect(await render()).toContain('Aún no tienes clientes.');
    expect(await render({ q: 'zz' })).toContain('No hay clientes con esa búsqueda.');
    expect(await render({ aviso: 'error-exportar' })).toContain('No hemos podido preparar el archivo.');
  });
});
