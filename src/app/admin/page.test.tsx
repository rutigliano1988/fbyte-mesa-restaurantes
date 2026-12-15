import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePlatformStats } from '@/lib/stats/fixtures';
import type { PlatformStats } from '@/lib/stats/rows';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/guards', () => ({ requirePlatformAdmin: vi.fn(async () => ({ id: 'u1', email: 'soporte@fbyte.es' })) }));
vi.mock('@/app/admin/demo-actions', () => ({ resetDemoAction: vi.fn() }));
const rows = [
  { id: 'r1', name: 'La Taberna', slug: 'la-taberna', status: 'active', created_at: '2026-11-01T10:00:00Z' },
  { id: 'r2', name: 'Casa Pepe', slug: 'casa-pepe', status: 'setup', created_at: '2026-11-02T10:00:00Z' },
];
const order = vi.fn(async (): Promise<{ data: Record<string, unknown>[]; error: null }> => ({ data: rows, error: null }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: () => ({ select: () => ({ order }) }) })) }));
let metrics: PlatformStats | Error;
vi.mock('@/lib/stats/data', () => ({
  getPlatformStats: vi.fn(async () => {
    if (metrics instanceof Error) throw metrics;
    return metrics;
  }),
}));

const { requirePlatformAdmin } = await import('@/lib/auth/guards');
const { default: AdminHome } = await import('./page');

const render = async () => renderToStaticMarkup(await AdminHome());

beforeEach(() => {
  metrics = samplePlatformStats();
});

describe('portada de /admin', () => {
  it('solo FByte; bajo los recuentos por estado, las reservas de este mes y del pasado', async () => {
    const html = await render();
    expect(requirePlatformAdmin).toHaveBeenCalled();
    expect(html.indexOf('>En configuración</span>')).toBeLessThan(html.indexOf('Reservas en todos los restaurantes'));
    expect(html).toContain('<dt class="text-sm font-bold text-muted">Este mes (diciembre de 2026, en curso)</dt><dd class="mt-2 text-4xl font-black">120</dd>');
    expect(html).toContain('<span aria-hidden="true">▲ </span><span class="font-bold">Sube un 20\u00a0%</span><span class="text-muted"> frente al mes pasado completo</span>');
    expect(html).toContain('<dt class="text-sm font-bold text-muted">Mes pasado (noviembre de 2026)</dt><dd class="mt-2 text-4xl font-black">100</dd>');
  });

  it('por origen y los que más reservan (con enlace a su ficha)', async () => {
    const html = await render();
    expect(html).toContain('<span>Online</span><span class="font-bold">70</span>');
    expect(html).toContain('<span>Walk-in</span><span class="font-bold">10</span>');
    expect(html).toMatch(/<a [^>]*href="\/admin\/restaurantes\/r1"[^>]*>La Taberna<\/a> · 50 reservas/);
    metrics = { ...samplePlatformStats(), top: [] };
    expect(await render()).toContain('Todavía no hay reservas este mes.');
  });

  it('si fallan las métricas, lo dice y la lista de restaurantes se sigue viendo (log sin datos)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    metrics = new Error('platform_stats: FORBIDDEN');
    const html = await render();
    expect(html).toContain('No hemos podido cargar las métricas de reservas.');
    expect(html).toContain('>La Taberna</span>');
    expect(log).toHaveBeenCalledWith('[admin.metricas]', 'platform_stats: FORBIDDEN');
    log.mockRestore();
  });
});

describe('la demo en /admin', () => {
  const demo = { id: 'r3', name: 'Casa Candela', slug: 'demo', status: 'active', created_at: '2026-11-10T08:15:00Z', is_demo: true };

  it('sale en la lista con la etiqueta «Demo», pero no cuenta en las tarjetas por estado', async () => {
    order.mockResolvedValueOnce({ data: [{ ...rows[0], is_demo: false }, { ...rows[1], is_demo: false }, demo], error: null });
    const html = await render();
    expect(html).toMatch(/>Casa Candela<\/span>[\s\S]*?>Demo<\/span>/);
    // Activos, en configuración y desactivados: 1, 1 y 0 (sin la demo, que también está activa).
    expect(html.match(/<p class="mt-3 text-4xl font-black">\d+<\/p>/g)).toEqual([
      '<p class="mt-3 text-4xl font-black">1</p>',
      '<p class="mt-3 text-4xl font-black">1</p>',
      '<p class="mt-3 text-4xl font-black">0</p>',
    ]);
  });

  it('la tarjeta de la demo enlaza a su panel; sin demo, invita a crearla', async () => {
    order.mockResolvedValueOnce({ data: [...rows, demo], error: null });
    expect(await render()).toMatch(/<a [^>]*href="\/panel\/r3"[^>]*>Abrir su panel<\/a>/);
    expect(await render()).toContain('Todavía no hay demo. Créala con el botón.');
  });
});
