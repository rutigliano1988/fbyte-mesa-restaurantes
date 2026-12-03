import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MapEmbed } from '@/components/public/MapEmbed';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
vi.mock('@/lib/public/data', () => ({ getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant: SAMPLE_RESTAURANT })) }));

const { cookieSections } = await import('@/lib/legal/cookies');
const { default: CookiesPage } = await import('./page');

/** Lo mismo que escapa React al pintar texto. */
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

describe('página de la política de cookies', () => {
  it('lleva el aviso de plantilla, un párrafo por línea y, en el pie, aviso legal, privacidad y cookies', async () => {
    const html = renderToStaticMarkup(await CookiesPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('PENDIENTE DE REVISIÓN LEGAL');
    expect(html).toContain('>Política de cookies</h1>');
    for (const s of cookieSections(SAMPLE_RESTAURANT, 'es')) {
      for (const line of s.body.split('\n')) expect(html, s.heading).toContain(`>${escapeHtml(line)}</p>`);
    }
    const footer = html.slice(html.indexOf('<footer'));
    expect(footer).toContain('href="/la-taberna/aviso-legal?lang=es"');
    expect(footer).toContain('href="/la-taberna/privacidad?lang=es"');
    expect(footer).toContain('href="/la-taberna/cookies?lang=es"');
    expect(footer).toContain('>Política de cookies</a>');
  });

  it('en inglés, con ?lang=en', async () => {
    const html = renderToStaticMarkup(await CookiesPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve({ lang: 'en' }) }));
    expect(html).toContain('>Cookie policy</h1>');
    expect(html).toContain('href="/la-taberna/cookies?lang=en"');
  });

  it('el aviso del mapa enlaza a la política de cookies', () => {
    const html = renderToStaticMarkup(
      <MapEmbed
        src="https://maps.example/embed"
        title="Mapa"
        buttonLabel="Ver mapa"
        notice="El mapa lo carga Google Maps, que puede usar cookies."
        policy={{ href: '/la-taberna/cookies?lang=es', label: 'Política de cookies' }}
      />,
    );
    expect(html).toMatch(/El mapa lo carga Google Maps, que puede usar cookies\. <a [^>]*href="\/la-taberna\/cookies\?lang=es"/);
    expect(html).toContain('>Política de cookies</a>');
    expect(html).not.toContain('<iframe');
  });
});
