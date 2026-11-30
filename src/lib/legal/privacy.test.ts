import { describe, expect, it } from 'vitest';
import { LOCALES, type Locale } from '@/lib/i18n/locales';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { privacySections } from './privacy';

type LocalFacts = { processors: string; years: string; hours: string; usa: string; allergies: string; article: (letter: string) => string };

/** Lo que cambia con el idioma: subencargados, plazos, EE. UU., el aviso de las alergias y cómo se cita el art. 6.1 RGPD. */
const LOCAL_FACTS: Record<Locale, LocalFacts> = {
  es: { processors: 'Supabase (UE), Vercel, Resend y Cloudflare (Turnstile)', years: '3 años', hours: '24 horas', usa: 'EE. UU.', allergies: 'alergias', article: (l) => `art. 6.1.${l} RGPD` },
  en: { processors: 'Supabase (EU), Vercel, Resend and Cloudflare (Turnstile)', years: '3 years', hours: '24 hours', usa: 'US', allergies: 'allergies', article: (l) => `Art. 6(1)(${l}) GDPR` },
  ca: { processors: 'Supabase (UE), Vercel, Resend i Cloudflare (Turnstile)', years: '3 anys', hours: '24 hores', usa: 'EUA', allergies: 'al·lèrgies', article: (l) => `art. 6.1.${l} RGPD` },
  fr: { processors: 'Supabase (UE), Vercel, Resend et Cloudflare (Turnstile)', years: '3 ans', hours: '24 heures', usa: 'États-Unis', allergies: 'allergies', article: (l) => `art. 6.1.${l} du RGPD` },
  de: { processors: 'Supabase (EU), Vercel, Resend und Cloudflare (Turnstile)', years: '3 Jahren', hours: '24 Stunden', usa: 'USA', allergies: 'Allergien', article: (l) => `Art. 6 Abs. 1 lit. ${l} DSGVO` },
  it: { processors: 'Supabase (UE), Vercel, Resend e Cloudflare (Turnstile)', years: '3 anni', hours: '24 ore', usa: 'USA', allergies: 'allergie', article: (l) => `art. 6, par. 1, lett. ${l}) GDPR` },
};

/** `needle` como palabras sueltas: «3 años» no vale dentro de «28013 años». */
const asWords = (needle: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u');

describe('política de privacidad de las reservas', () => {
  it('en los seis idiomas, con las mismas ocho secciones y lo que pide el art. 13 del RGPD', () => {
    for (const locale of LOCALES) {
      const sections = privacySections(SAMPLE_RESTAURANT, locale);
      expect(sections, locale).toHaveLength(8);
      const text = sections.map((s) => `${s.heading} ${s.body}`).join(' ');
      for (const fact of ['Taberna Pepe SL', 'B12345674', 'Calle Mayor 1, 28013 Madrid', 'hola@lataberna.es', 'FByte Solutions', 'aepd.es']) {
        expect(text, `${locale}: ${fact}`).toContain(fact);
      }
      const local = LOCAL_FACTS[locale];
      expect(text, `${locale}: subencargados`).toContain(local.processors);
      // Reserva (contrato o medidas precontractuales), ficha y seguridad (interés legítimo) y comerciales (consentimiento).
      for (const letter of ['a', 'b', 'f']) expect(text, `${locale}: art. 6.1.${letter}`).toContain(local.article(letter));
      for (const fact of [local.years, local.hours, local.usa, local.allergies]) expect(text, `${locale}: ${fact}`).toMatch(asWords(fact));
      for (const s of sections) expect(s.heading.trim() && s.body.trim(), locale).toBeTruthy();
      for (const s of sections) for (const line of s.body.split('\n')) expect(line.trim(), `${locale}: ${s.heading}`).not.toBe('');
    }
  });

  it('el plazo es solo el de la ficha (3 años sin actividad), sin «mientras sea necesario para tu reserva»', () => {
    const text = privacySections(SAMPLE_RESTAURANT, 'es').map((s) => s.body).join(' ');
    expect(text).not.toContain('Mientras sea necesario');
    expect(text).toContain('También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).');
  });

  it('sin razón social usa el nombre del restaurante', () => {
    const responsible = privacySections({ ...SAMPLE_RESTAURANT, legalName: null }, 'es').find((s) => s.heading === 'Responsable');
    expect(responsible?.body).toContain('La Taberna de Pepe');
  });
});
