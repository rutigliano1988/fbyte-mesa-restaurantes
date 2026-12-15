import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
vi.mock('@/lib/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/env')>()),
  siteUrl: () => 'https://mesa.test',
}));
let restaurant: PublicRestaurant;
vi.mock('@/lib/public/data', () => ({
  getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant })),
  getPublicMenu: vi.fn(async () => null),
  mediaUrl: (path: string) => `https://media.test/${path}`,
}));
vi.mock('@/lib/booking/data', () => ({ isBookingEnabled: vi.fn(async () => false), getPublicBookingDay: vi.fn(async () => null) }));
vi.mock('@/components/public/MenuViewCounter', () => ({ MenuViewCounter: () => null }));

const home = await import('./page');
const menu = await import('./menu/page');
const booking = await import('./reservar/page');

const props = (sp: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: restaurant.slug }), searchParams: Promise.resolve(sp) });
const DEMO = { ...SAMPLE_RESTAURANT, slug: 'demo', name: 'Casa Candela', isDemo: true };

beforeEach(() => {
  restaurant = DEMO;
});

describe('páginas públicas de la demo', () => {
  it('mini-web, carta y reserva: noindex y nofollow', async () => {
    for (const page of [home, menu, booking]) {
      expect((await page.generateMetadata(props())).robots).toEqual({ index: false, follow: false });
    }
  });

  it('un restaurante real no cambia: sin robots', async () => {
    restaurant = SAMPLE_RESTAURANT;
    for (const page of [home, menu, booking]) {
      expect((await page.generateMetadata(props())).robots).toBeUndefined();
    }
  });

  it('la mini-web enseña el aviso en el idioma de la página; la de un restaurante real, no', async () => {
    const es = renderToStaticMarkup(await home.default(props()));
    expect(es).toContain('<p role="note" class="bg-peach px-4 py-2 text-center text-sm font-bold text-ink">Restaurante de demostración: los datos son inventados.</p>');
    expect(renderToStaticMarkup(await home.default(props({ lang: 'en' })))).toContain('Demo restaurant: all the data is made up.');
    restaurant = SAMPLE_RESTAURANT;
    expect(renderToStaticMarkup(await home.default(props()))).not.toContain('role="note"');
  });
});
