import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { COOKIE_POLICY_TITLE, cookieSections } from './cookies';

describe('política de cookies de la web del restaurante', () => {
  it('en los seis idiomas, con las mismas seis secciones y sin textos vacíos', () => {
    for (const locale of LOCALES) {
      const sections = cookieSections(SAMPLE_RESTAURANT, locale);
      expect(sections, locale).toHaveLength(6);
      expect(COOKIE_POLICY_TITLE[locale].trim(), locale).not.toBe('');
      for (const s of sections) {
        expect(s.heading.trim(), locale).not.toBe('');
        for (const line of s.body.split('\n')) expect(line.trim(), `${locale}: ${s.heading}`).not.toBe('');
      }
    }
  });

  it('dice lo que hace la web: sin cookies propias, idioma en la URL, Google Maps al pulsar su botón y Turnstile al reservar', () => {
    for (const locale of LOCALES) {
      const text = cookieSections(SAMPLE_RESTAURANT, locale)
        .map((s) => `${s.heading} ${s.body}`)
        .join(' ');
      for (const fact of ['Taberna Pepe SL', 'hola@lataberna.es', '?lang=en', 'Google', 'Cloudflare Turnstile', 'FByte Solutions', getMessages(locale).viewMap]) {
        expect(text, `${locale}: ${fact}`).toContain(fact);
      }
    }
  });

  it('en castellano, los textos tal cual', () => {
    const text = cookieSections(SAMPLE_RESTAURANT, 'es').map((s) => s.body).join('\n');
    expect(text).toContain('no usan cookies propias: ni de análisis, ni de publicidad, ni para recordarte.');
    expect(text).toContain('El mapa solo se carga si pulsas «Ver mapa».');
    expect(COOKIE_POLICY_TITLE.es).toBe('Política de cookies');
  });

  it('sin razón social ni email: el nombre del restaurante y un guion', () => {
    const text = cookieSections({ ...SAMPLE_RESTAURANT, legalName: null, contactEmail: null }, 'es').map((s) => s.body).join(' ');
    expect(text).toContain('La Taberna de Pepe');
    expect(text).toContain('escribe a —.');
  });
});

describe('cookies de la demo', () => {
  it('nombra a FByte y su email, no los datos inventados del restaurante', () => {
    for (const locale of LOCALES) {
      const text = cookieSections({ ...SAMPLE_RESTAURANT, isDemo: true }, locale).map((s) => s.body).join(' ');
      expect(text, locale).toContain('FByte Solutions LLC');
      expect(text, locale).toContain('info@fbytesolutions.com');
      expect(text, locale).not.toContain('Taberna Pepe SL');
      expect(text, locale).not.toContain('hola@lataberna.es');
    }
  });
});
