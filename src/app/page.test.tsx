import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config/brand', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/config/brand')>();
  return { BRAND: { ...real.BRAND, contact: { whatsapp: '', email: '' } } };
});

const { BRAND } = await import('@/config/brand');
const { default: Home, generateMetadata } = await import('./page');
const contact = BRAND.contact as { whatsapp: string; email: string };
const render = () => renderToStaticMarkup(<Home />);

afterEach(() => {
  contact.whatsapp = '';
  contact.email = '';
  vi.unstubAllEnvs();
});

describe('portada', () => {
  it('con WhatsApp y email: titular con «Ver la demo» y «Escríbenos», seis funciones, tres pasos y los dos botones', () => {
    contact.whatsapp = '600000000';
    contact.email = 'hola@fbytesolutions.com';
    const html = render();
    expect(html).toContain('<h1');
    expect(html).toContain('Tu restaurante, en un solo panel.');
    expect(html).toMatch(/<a [^>]*href="\/demo"[^>]*>Ver la demo<\/a>/);
    expect(html).toMatch(/<a [^>]*href="#contacto"[^>]*>Escríbenos<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/login"[^>]*>Entrar al panel<\/a>/);
    expect(html.match(/<h3/g)).toHaveLength(9);
    expect(html).toContain('id="contacto"');
    expect(html).toContain('href="https://wa.me/34600000000?text=Hola%2C%20me%20interesa%20Mesa%20para%20mi%20restaurante."');
    expect(html).toContain('href="mailto:hola@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s%20de%20Mesa"');
    expect(html).toMatch(/<a [^>]*href="\/legal\/aviso-legal"[^>]*>Aviso legal<\/a>/);
  });

  it('sin datos de contacto: ni «Escríbenos» ni sección de contacto', () => {
    const html = render();
    expect(html).not.toContain('Escríbenos');
    expect(html).not.toContain('id="contacto"');
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('mailto:');
    expect(html).toContain('Ver la demo');
  });

  it('solo con email: su botón y «Escríbenos», sin WhatsApp', () => {
    contact.email = 'hola@fbytesolutions.com';
    const html = render();
    expect(html).toContain('mailto:hola@fbytesolutions.com');
    expect(html).not.toContain('wa.me');
    expect(html).toContain('>Escríbenos</a>');
  });

  it('metadatos: título, descripción, canónica y base con NEXT_PUBLIC_SITE_URL e imagen para redes', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://mesa.fbytesolutions.com');
    const m = await generateMetadata();
    expect(m.title).toEqual({ absolute: 'Mesa · Reservas, carta digital y la web de tu restaurante' });
    expect(m.description).toMatch(/^Reservas online y por teléfono/);
    expect(m.metadataBase?.toString()).toBe('https://mesa.fbytesolutions.com/');
    expect(m.alternates?.canonical).toBe('/');
    expect(m.robots).toBeUndefined();
    expect(m.openGraph).toMatchObject({ type: 'website', locale: 'es_ES', url: '/' });
    expect((m.openGraph as { images?: { url: string }[] }).images?.[0]?.url).toBe('/landing/og.jpg');
  });

  it('capturas: la sección «Así se ve» con cada captura y su texto alternativo', () => {
    const html = render();
    expect(html).toContain('Así se ve');
    for (const alt of [`Panel de ${BRAND.productName}: las reservas del día`, 'Carta digital de un restaurante en el móvil']) {
      expect(html).toMatch(new RegExp(`<img [^>]*alt="${alt}`));
    }
    expect(html.match(/<figure/g)).toHaveLength(4);
  });
});
