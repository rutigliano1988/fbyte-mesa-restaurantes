import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
vi.mock('@/lib/public/data', () => ({ getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant: SAMPLE_RESTAURANT })) }));

const { privacySections } = await import('@/lib/legal/privacy');
const { default: PrivacyPage } = await import('./page');

/** Lo mismo que escapa React al pintar texto. */
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

describe('página de la política de privacidad', () => {
  it('lleva el aviso de plantilla, un párrafo por línea de cada sección y el enlace en el pie', async () => {
    const html = renderToStaticMarkup(await PrivacyPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('PENDIENTE DE REVISIÓN LEGAL');
    for (const s of privacySections(SAMPLE_RESTAURANT, 'es')) {
      for (const line of s.body.split('\n')) expect(html, s.heading).toContain(`>${escapeHtml(line)}</p>`);
    }
    const footer = html.slice(html.indexOf('<footer'));
    expect(footer).toContain('href="/la-taberna/privacidad?lang=es"');
    expect(footer).toContain('>Política de privacidad</a>');
  });
});
