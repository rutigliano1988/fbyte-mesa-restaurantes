import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { SAMPLE_MENU_JSON } from '@/lib/public/menu-fixtures';
import { parsePublicMenu, type PublicMenuData } from '@/lib/public/menu-schema';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
let menu: PublicMenuData | null;
vi.mock('@/lib/public/data', () => ({
  getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant: SAMPLE_RESTAURANT })),
  getPublicMenu: vi.fn(async () => menu),
  mediaUrl: (path: string) => `https://media.test/${path}`,
}));
vi.mock('@/lib/booking/data', () => ({ isBookingEnabled: vi.fn(async () => false) }));
// El contador real no pinta nada (y en el servidor no se ejecuta): en la prueba, una marca con lo que contaría.
vi.mock('@/components/public/MenuViewCounter', () => ({
  MenuViewCounter: ({ slug, menuId }: { slug: string; menuId: string }) => <i data-counter={`${slug}/${menuId}`} />,
}));

const { default: PublicMenuPage } = await import('./page');

const render = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await PublicMenuPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve(sp) }));

// Dos cartas fijas (sin horario): la de ejemplo y una copia, «Vinos».
const carta = SAMPLE_MENU_JSON.menus[0];
const TWO_MENUS = { ...SAMPLE_MENU_JSON, menus: [carta, { ...carta, id: 'vinos-1', names: { es: 'Vinos' } }] };

beforeEach(() => {
  menu = parsePublicMenu(TWO_MENUS);
});

describe('carta pública: contador de visitas', () => {
  it('cuenta la carta que se ve: la primera sin ?carta y la de la pestaña elegida con ?carta=', async () => {
    expect(await render()).toContain('data-counter="la-taberna/carta-1"');
    const html = await render({ carta: 'vinos-1' });
    expect(html).toContain('data-counter="la-taberna/vinos-1"');
    expect(html.match(/data-counter=/g)).toHaveLength(1);
  });

  it('sin cartas que enseñar, no cuenta nada', async () => {
    menu = null;
    expect(await render()).not.toContain('data-counter');
  });
});
