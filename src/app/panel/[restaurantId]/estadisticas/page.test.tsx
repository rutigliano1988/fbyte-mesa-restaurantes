import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import { sampleStats } from '@/lib/stats/fixtures';
import type { RestaurantStats } from '@/lib/stats/rows';

vi.mock('server-only', () => ({}));
vi.mock('next/form', () => ({ default: (props: ComponentProps<'form'>) => <form {...props} /> }));

const R = '11111111-1111-4111-8111-111111111111';
const NBSP = '\u00a0';
let ctx: PanelContext;
let stats: RestaurantStats;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const getRestaurantStats = vi.fn(async () => stats);
vi.mock('@/lib/stats/data', () => ({ getRestaurantStats }));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: StatsPage } = await import('./page');

const context = (role: PanelContext['role'], readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly,
});

async function render(sp: Record<string, string> = {}) {
  return renderToStaticMarkup(await StatsPage({ params: Promise.resolve({ restaurantId: R }), searchParams: Promise.resolve(sp) }));
}

/** La tarjeta (<div>…</div>) de una cifra principal. */
const card = (html: string, label: string) => html.match(new RegExp(`<dt[^>]*>${label}</dt>.*?</div>`))?.[0] ?? '';

beforeEach(() => {
  ctx = context('admin');
  stats = sampleStats();
  getRestaurantStats.mockClear();
});

describe('estadísticas: cifras principales', () => {
  it('pide stats.view y lee el periodo de la URL (fechas a mano o, si no, «Últimos 30 días»)', async () => {
    await render({ desde: '2026-12-07', hasta: '2026-12-09' });
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'stats.view');
    expect(getRestaurantStats).toHaveBeenCalledWith(R, { preset: null, from: '2026-12-07', to: '2026-12-09' });
    await render({ periodo: 'nada' });
    expect(getRestaurantStats).toHaveBeenLastCalledWith(R, expect.objectContaining({ preset: '30' }));
  });

  it('título del periodo y con qué se compara', async () => {
    const html = await render({ desde: '2026-12-07', hasta: '2026-12-09' });
    expect(html).toContain('>Del 07/12/2026 al 09/12/2026</h2>');
    expect(html).toContain('Se compara con los 3 días anteriores, del 04/12/2026 al 06/12/2026.');
  });

  it('con un periodo de un día, se compara con «el día anterior»', async () => {
    stats = { ...sampleStats(), from: '2026-12-09', to: '2026-12-09', previousFrom: '2026-12-08', previousTo: '2026-12-08' };
    const html = await render({ desde: '2026-12-09', hasta: '2026-12-09' });
    expect(html).toContain('Se compara con el día anterior, el 08/12/2026.');
    expect(html).toContain('Día de servicio el 09/12/2026.');
    expect(html).not.toContain('Días de servicio');
    expect(html).not.toContain('1 días');
  });

  it('seis cifras con su valor y su variación en palabras (la flecha, oculta para el lector de pantalla)', async () => {
    const html = await render();
    expect(card(html, 'Reservas')).toContain('>12</dd>');
    expect(card(html, 'Reservas')).toContain(`<span aria-hidden="true">▲ </span><span class="font-bold">Sube un 20${NBSP}%</span><span class="text-muted"> · antes, 10</span>`);
    expect(card(html, 'Comensales')).toContain('>Igual</span>');
    expect(card(html, 'Ocupación media')).toContain(`>106${NBSP}%</dd>`);
    expect(card(html, 'Ocupación media')).toContain(`Baja un 5${NBSP}%`);
    expect(card(html, 'Tasa de cancelación')).toContain(`>13${NBSP}%</dd>`);
    expect(card(html, 'Tasa de cancelación')).toContain('>Nuevo</span>');
    expect(card(html, 'Tasa de cancelación')).toContain('>2 canceladas</dd>');
    expect(card(html, 'Tasa de no-show')).toContain(`>8${NBSP}%</dd>`);
    expect(card(html, 'Tasa de no-show')).toContain('>1 no-show</dd>');
    expect(card(html, 'Antelación media')).toContain('>25 h</dd>');
    expect(card(html, 'Antelación media')).toContain('>Sin datos para comparar</span><span class="text-muted"> · antes, —</span>');
    expect(html).toMatch(/<dl class="grid[^"]*">/);
  });

  it('pendientes ahora, aparte; y la nota de la ocupación (plazas, hasta hoy y por encima del 100 %)', async () => {
    const html = await render();
    expect(html).toContain('<span class="font-bold">Pendientes ahora:</span> 1 reserva de este periodo espera confirmación y no cuenta en las cifras.');
    expect(html).toContain(`href="/panel/${R}/reservas"`);
    expect(html).toContain('entre las plazas de tus mesas activas (6 plazas). Solo cuentan los servicios hasta hoy.');
    expect(html).toContain(`Pasa del 100${NBSP}%: alguna mesa se ha usado más de una vez en el mismo servicio.`);
    stats = { ...sampleStats(), capacity: 0, totals: { ...sampleStats().totals, pending: 0, occupancy: null }, byService: [] };
    const empty = await render();
    expect(empty).not.toContain('Pendientes ahora');
    expect(empty).toContain('Sin mesas activas no podemos calcular la ocupación.');
    expect(empty).not.toContain('Pasa del 100');
  });

  it('«Exportar a CSV» (POST con las fechas del periodo) para Administrador y Encargado; FByte en soporte, no', async () => {
    for (const role of ['admin', 'manager'] as const) {
      ctx = context(role);
      const html = await render({ desde: '2026-12-07', hasta: '2026-12-09' });
      expect(html, role).toContain(`action="/panel/${R}/estadisticas/exportar" method="post"`);
      expect(html, role).toContain('<input type="hidden" name="desde" value="2026-12-07"/><input type="hidden" name="hasta" value="2026-12-09"/>');
    }
    ctx = context('admin', true);
    const html = await render();
    expect(html).not.toContain('Exportar a CSV');
    expect(html).toContain('>Reservas</dt>');
  });

  it('el aviso si falló la exportación', async () => {
    expect(await render({ aviso: 'error-exportar' })).toContain('No hemos podido preparar el archivo.');
    expect(await render()).not.toContain('No hemos podido preparar el archivo.');
  });
});

describe('estadísticas: gráficos, servicios y carta', () => {
  it('cuatro gráficos de comensales (por día, día de la semana, servicio y origen), cada uno con role="img" y «Ver datos»', async () => {
    const html = await render();
    for (const title of ['Comensales por día', 'Comensales por día de la semana', 'Comensales por servicio', 'Comensales por origen']) {
      expect(html, title).toContain(`>${title}</h3>`);
      expect(html, title).toContain(`<svg role="img" aria-label="${title}: `);
    }
    expect(html.match(/>Ver datos<span class="sr-only">/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Comensales por servicio: 40 comensales en total; el máximo, 22 comensales (Cena)."');
    expect(html).toContain('>Fuera de horario</th>');
  });

  it('sin comensales, en lugar de los gráficos lo dice', async () => {
    const s = sampleStats();
    stats = { ...s, totals: { ...s.totals, covers: 0 } };
    const html = await render();
    expect(html).toContain('No hay comensales en este periodo.');
    expect(html).not.toContain('<svg');
  });

  it('ocupación por servicio en una tabla con encabezados, en una región con foco', async () => {
    const html = await render();
    expect(html).toMatch(/<div role="region" aria-label="Tabla de ocupación por servicio" tabindex="0" class="[^"]*focus-visible:outline-3/);
    for (const header of ['Servicio', 'Reservas', 'Comensales', 'Servicios abiertos', 'Ocupación']) expect(html).toContain(`>${header}</th>`);
    expect(html).toMatch(new RegExp(`>Cena</th><td class="px-3 py-2 text-right">6</td><td class="px-3 py-2 text-right">22</td><td class="px-3 py-2 text-right">3</td><td class="px-3 py-2 text-right font-bold">122${NBSP}%</td>`));
    expect(html).toContain('>Fuera de horario</th><td class="px-3 py-2 text-right">1</td><td class="px-3 py-2 text-right">2</td><td class="px-3 py-2 text-right">—</td>');
  });

  it('visitas por carta, de más a menos, con desde cuándo se cuentan', async () => {
    const html = await render();
    expect(html).toContain('>Visitas a la carta</h2>');
    expect(html).toContain('Se cuentan desde el 01/12/2026.');
    const list = html.slice(html.indexOf('<ol'), html.indexOf('</ol>'));
    expect(list.indexOf('Carta')).toBeLessThan(list.indexOf('Vinos'));
    expect(list).toContain('>12 visitas</span>');
    expect(list).toContain('>0 visitas</span>');
    stats = { ...sampleStats(), menus: [{ id: 'm9', name: 'Vieja', active: false, views: 1 }] };
    expect(await render()).toContain('Vieja<span class="font-normal text-muted"> (desactivada)</span></span><span>1 visita</span>');
    stats = { ...sampleStats(), menus: [] };
    expect(await render()).toContain('No hay visitas a la carta en este periodo.');
  });
});
