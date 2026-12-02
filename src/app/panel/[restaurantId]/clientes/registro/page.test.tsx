import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditPage } from '@/lib/customers/data';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const G = '33333333-3333-4333-8333-333333333333';
let log: AuditPage;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ({ role: 'admin', readOnly: false })) }));
const getAuditPage = vi.fn(async () => log);
vi.mock('@/lib/customers/data', () => ({
  AUDIT_PER_PAGE: 50,
  getAuditPage,
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Atlantic/Canary' })),
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: CustomerAuditPage } = await import('./page');

const render = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await CustomerAuditPage({ params: Promise.resolve({ restaurantId: R }), searchParams: Promise.resolve(sp) }));

const at = Date.parse('2026-12-02T09:15:00Z');

beforeEach(() => {
  getAuditPage.mockClear();
  log = {
    total: 4,
    team: [{ userId: 'u1', name: 'Marta Ruiz', email: 'marta@example.com' }],
    entries: [
      { id: '1', customerId: C, action: 'downloaded_data', actorId: 'u1', rows: null, createdMs: at, customerName: 'Ana Núñez', customerAnonymized: false },
      { id: '2', customerId: null, action: 'exported_csv', actorId: 'u1', rows: 12, createdMs: at, customerName: null, customerAnonymized: false },
      { id: '3', customerId: G, action: 'auto_anonymized', actorId: null, rows: null, createdMs: at, customerName: 'Cliente anonimizado', customerAnonymized: true },
      { id: '4', customerId: G, action: 'marketing_revoked', actorId: 'u9', rows: null, createdMs: at, customerName: 'Cliente anonimizado', customerAnonymized: true },
    ],
  };
});

describe('registro de clientes', () => {
  it('solo para el Administrador (customers.delete); pide la página de la URL', async () => {
    await render({ pagina: '2' });
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.delete');
    expect(getAuditPage).toHaveBeenCalledWith(R, 2);
    await render({ pagina: 'x' });
    expect(getAuditPage).toHaveBeenLastCalledWith(R, 1);
  });

  it('fecha y hora local, quién, qué en castellano y cliente (enlace, número exportado o «Cliente anonimizado»)', async () => {
    const html = await render();
    expect(html).toContain('02/12/2026 09:15');
    expect(html).toContain('Marta Ruiz');
    expect(html).toContain('Mesa (automático)');
    expect(html).toContain('Alguien que ya no está en el equipo');
    expect(html).toContain('Descargó sus datos (PDF)');
    expect(html).toContain('Exportó a CSV los clientes con consentimiento comercial');
    expect(html).toContain(`href="/panel/${R}/clientes/${C}"`);
    expect(html).toContain('12 clientes');
    expect(html).toContain('>Cliente anonimizado</td>');
    expect(html).not.toContain(`/clientes/${G}`);
  });

  it('la tabla desplazable es una región enfocable con nombre', async () => {
    const html = await render();
    expect(html).toMatch(/role="region"[^>]*aria-label="Registro de clientes"[^>]*tabindex="0"|tabindex="0"[^>]*role="region"/);
  });

  it('vacío y paginación', async () => {
    log = { total: 0, team: [], entries: [] };
    expect(await render()).toContain('Todavía no hay nada en el registro.');
    log = { ...log, total: 120, entries: [] };
    const html = await render({ pagina: '2' });
    expect(html).toContain('Página 2 de 3');
    expect(html).toContain(`href="/panel/${R}/clientes/registro"`);
    expect(html).toContain(`href="/panel/${R}/clientes/registro?pagina=3"`);
  });

  it('una página fuera de rango lo dice y lleva a la última, sin «Página 9 de 3»', async () => {
    log = { total: 120, team: [], entries: [] };
    const html = await render({ pagina: '9' });
    expect(html).toContain('La página 9 no existe: solo hay 3.');
    expect(html).toContain(`href="/panel/${R}/clientes/registro?pagina=3"`);
    expect(html).not.toContain('Página 9 de 3');
    expect(html).not.toContain('Todavía no hay nada');
  });
});
