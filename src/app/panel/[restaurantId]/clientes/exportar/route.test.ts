import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { CsvCustomer } from '@/lib/customers/csv';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
let ctx: PanelContext;
let rows: CsvCustomer[];
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  getMarketingCustomers: vi.fn(async () => rows),
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { getMarketingCustomers } = await import('@/lib/customers/data');
const { POST } = await import('./route');

const context = (readOnly = false, status: PanelContext['restaurant']['status'] = 'active'): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status },
  role: 'admin',
  readOnly,
});
const post = () => POST(new Request(`https://mesa.test/panel/${R}/clientes/exportar`, { method: 'POST' }), { params: Promise.resolve({ restaurantId: R }) });

beforeEach(() => {
  ctx = context();
  rows = [
    { name: 'Ana', email: 'ana@example.com', phone: '+34612345678', marketingOptInMs: Date.parse('2026-01-01T10:00:00Z'), visitsCount: 2, lastVisitMs: null },
    { name: '=Malo', email: 'malo@example.com', phone: null, marketingOptInMs: null, visitsCount: 0, lastVisitMs: null },
  ];
  rpc.mockClear();
});

describe('POST /panel/[id]/clientes/exportar', () => {
  it('pide customers.export, anota cuántos y devuelve el CSV como descarga sin caché', async () => {
    const res = await post();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.export');
    expect(rpc).toHaveBeenCalledWith('log_customer_export', { p_restaurant_id: R, p_rows: 2 });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="clientes-la-taberna-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Ana;ana@example.com;612 34 56 78;01/01/2026;2;');
    expect(text).toContain("'=Malo;");
  });

  it('si no se puede anotar, no hay archivo: vuelve a la lista con un aviso (303) y lo registra sin datos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } });
    const res = await post();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://mesa.test/panel/${R}/clientes?aviso=error-exportar`);
    expect(log).toHaveBeenCalledWith('[clientes.exportar]', 'connection reset');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/ana@example|Malo/);
    log.mockRestore();
  });

  it('si falla la lectura, tampoco hay archivo', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(getMarketingCustomers).mockRejectedValueOnce(new Error('customers: boom'));
    const res = await post();
    expect(res.status).toBe(303);
    expect(rpc).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('FByte en soporte o un restaurante desactivado: 404 sin anotar nada', async () => {
    ctx = context(true);
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    ctx = context(false, 'disabled');
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(rpc).not.toHaveBeenCalled();
  });
});
