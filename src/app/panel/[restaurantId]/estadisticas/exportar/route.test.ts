import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import { sampleStats } from '@/lib/stats/fixtures';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
let ctx: PanelContext;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const getRestaurantStats = vi.fn(async () => sampleStats());
vi.mock('@/lib/stats/data', () => ({ getRestaurantStats }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { POST } = await import('./route');

const context = (readOnly = false, status: PanelContext['restaurant']['status'] = 'active', role: PanelContext['role'] = 'admin'): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status },
  role,
  readOnly,
});

function post(fields: Record<string, string> = { desde: '2026-12-07', hasta: '2026-12-09' }) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return POST(new Request(`https://mesa.test/panel/${R}/estadisticas/exportar`, { method: 'POST', body }), {
    params: Promise.resolve({ restaurantId: R }),
  });
}

beforeEach(() => {
  ctx = context();
  getRestaurantStats.mockClear();
});

describe('POST /panel/[id]/estadisticas/exportar', () => {
  it('pide stats.view y devuelve el CSV del periodo del formulario como descarga sin caché', async () => {
    const res = await post();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'stats.view');
    expect(getRestaurantStats).toHaveBeenCalledWith(R, { preset: null, from: '2026-12-07', to: '2026-12-09' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="estadisticas-la-taberna-2026-12-07-2026-12-09.csv"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Fecha;Reservas;Comensales;Canceladas;No-shows;Online;Teléfono;Walk-in;Visitas a la carta\r\n');
    expect(text).toContain('07/12/2026;4;12;1;0;2;1;1;10\r\n');
  });

  it('el Encargado también exporta; sin fechas válidas, los últimos 30 días', async () => {
    ctx = context(false, 'active', 'manager');
    expect((await post({ desde: 'ayer', hasta: '' })).status).toBe(200);
    expect(getRestaurantStats).toHaveBeenCalledWith(R, expect.objectContaining({ preset: '30' }));
  });

  it('si falla la lectura, no hay archivo: vuelve a las estadísticas de ese periodo con un aviso (303), con un log sin datos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    getRestaurantStats.mockRejectedValueOnce(new Error('restaurant_stats: connection reset'));
    const res = await post();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://mesa.test/panel/${R}/estadisticas?desde=2026-12-07&hasta=2026-12-09&aviso=error-exportar`);
    expect(log).toHaveBeenCalledWith('[estadisticas.exportar]', 'restaurant_stats: connection reset');
    log.mockRestore();
  });

  it('FByte en soporte o un restaurante desactivado: 404 sin leer nada', async () => {
    ctx = context(true);
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    ctx = context(false, 'disabled');
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getRestaurantStats).not.toHaveBeenCalled();
  });
});
