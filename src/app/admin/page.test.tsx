import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePlatformStats } from '@/lib/stats/fixtures';
import type { PlatformStats } from '@/lib/stats/rows';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/guards', () => ({ requirePlatformAdmin: vi.fn(async () => ({ id: 'u1', email: 'soporte@fbyte.es' })) }));
const rows = [
  { id: 'r1', name: 'La Taberna', slug: 'la-taberna', status: 'active', created_at: '2026-11-01T10:00:00Z' },
  { id: 'r2', name: 'Casa Pepe', slug: 'casa-pepe', status: 'setup', created_at: '2026-11-02T10:00:00Z' },
];
const order = vi.fn(async () => ({ data: rows, error: null }));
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
