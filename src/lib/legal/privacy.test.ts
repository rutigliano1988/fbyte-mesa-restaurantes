import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/lib/i18n/locales';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { privacySections } from './privacy';

describe('política de privacidad de las reservas', () => {
  it('en los seis idiomas, con las mismas siete secciones y los datos del responsable', () => {
    for (const locale of LOCALES) {
      const sections = privacySections(SAMPLE_RESTAURANT, locale);
      expect(sections, locale).toHaveLength(7);
      const text = sections.map((s) => `${s.heading} ${s.body}`).join(' ');
      for (const fact of ['Taberna Pepe SL', 'B12345674', 'Calle Mayor 1, 28013 Madrid', 'hola@lataberna.es', 'FByte Solutions', 'Supabase', 'Vercel', 'Resend', 'Cloudflare Turnstile', 'aepd.es', '3']) {
        expect(text, `${locale}: ${fact}`).toContain(fact);
      }
      for (const s of sections) expect(s.heading.trim() && s.body.trim(), locale).toBeTruthy();
    }
  });

  it('sin razón social usa el nombre del restaurante', () => {
    expect(privacySections({ ...SAMPLE_RESTAURANT, legalName: null }, 'es')[0].body).toContain('La Taberna de Pepe');
  });
});
