import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { DataExportInput } from '@/lib/customers/data-document';
import { SAMPLE_EXPORT } from '@/lib/customers/fixtures';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
let ctx: PanelContext;
let input: DataExportInput | null;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({ getCustomerDataExport: vi.fn(async () => input) }));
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
const { getCustomerDataExport } = await import('@/lib/customers/data');
const { POST } = await import('./route');

const context = (readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role: 'admin',
  readOnly,
});
const post = (customerId = C) =>
  POST(new Request(`https://mesa.test/panel/${R}/clientes/${customerId}/datos`, { method: 'POST' }), {
    params: Promise.resolve({ restaurantId: R, customerId }),
  });

beforeEach(() => {
  ctx = context();
  input = SAMPLE_EXPORT;
  rpc.mockClear();
  vi.mocked(getCustomerDataExport).mockClear();
});

describe('POST /panel/[id]/clientes/[customerId]/datos', () => {
  it('pide customers.export, anota la descarga y devuelve un PDF sin caché ni datos del cliente en el nombre', async () => {
    const res = await post();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.export');
    expect(getCustomerDataExport).toHaveBeenCalledWith(R, C, expect.any(Number));
    expect(rpc).toHaveBeenCalledWith('log_customer_download', { p_customer_id: C });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="datos-cliente-22222222-2026-12-02.pdf"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(doc.getTitle()).toBe('Datos de Ana Núñez');
  });

  it('si no se puede anotar, no hay PDF: vuelve a la ficha con un aviso', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'CUSTOMER_ANONYMIZED' } });
    let res = await post();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://mesa.test/panel/${R}/clientes/${C}?aviso=error-descarga`);
    vi.mocked(getCustomerDataExport).mockRejectedValueOnce(new Error('reservations: boom'));
    res = await post();
    expect(res.status).toBe(303);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Ana|ana@example/);
    log.mockRestore();
  });

  it('404: ficha que no existe o anonimizada, id raro y FByte en soporte (sin anotar nada)', async () => {
    input = null;
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    input = SAMPLE_EXPORT;
    await expect(post('no-es-un-id')).rejects.toThrow('NEXT_NOT_FOUND');
    ctx = context(true);
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(rpc).not.toHaveBeenCalled();
  });
});
