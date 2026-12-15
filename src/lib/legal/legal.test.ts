import { describe, expect, it } from 'vitest';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { DPA_SECTIONS, DPA_VERSION } from './dpa';
import { legalNoticeSections } from './legal-notice';

describe('textos legales', () => {
  it('el contrato tiene versión y secciones', () => {
    expect(DPA_VERSION).toBe('2026-11-borrador');
    expect(DPA_SECTIONS.length).toBeGreaterThan(3);
    expect(DPA_SECTIONS.find((s) => s.heading === 'Subencargados')?.body).toContain(
      'Supabase (base de datos y archivos, UE), Vercel (alojamiento de la web), Resend (envío de emails) y Cloudflare (Turnstile, protección contra robots en la reserva online).',
    );
  });

  it('el aviso legal lleva los datos LSSI del restaurante', () => {
    const text = legalNoticeSections(SAMPLE_RESTAURANT).map((s) => s.body).join(' ');
    expect(text).toContain('Taberna Pepe SL');
    expect(text).toContain('B12345674');
    expect(text).toContain('Calle Mayor 1, 28013 Madrid');
    expect(text).toContain('hola@lataberna.es');
  });

  it('sin razón social usa el nombre del restaurante', () => {
    const text = legalNoticeSections({ ...SAMPLE_RESTAURANT, legalName: null, taxId: null }).map((s) => s.body).join(' ');
    expect(text).toContain('pertenece a La Taberna de Pepe, con CIF/NIF —');
  });
});

describe('aviso legal de la demo', () => {
  const sections = legalNoticeSections({ ...SAMPLE_RESTAURANT, isDemo: true });
  const text = sections.map((s) => s.body).join(' ');

  it('la web es de FByte, con su EIN, su domicilio y su contacto', () => {
    expect(text).toContain(
      'pertenece a FByte Solutions LLC, con EIN 35-2988815 y domicilio en 1209 Mountain Road Pl NE, Ste N, Albuquerque, NM 87110, USA. Contacto: info@fbytesolutions.com · +34 621 328 110.',
    );
    for (const invented of ['Taberna Pepe SL', 'B12345674', 'hola@lataberna.es', '910000000']) expect(text, invented).not.toContain(invented);
  });

  it('sin la sección «Plataforma», que diría que FByte presta el servicio a FByte', () => {
    expect(legalNoticeSections(SAMPLE_RESTAURANT).map((s) => s.heading)).toContain('Plataforma');
    expect(sections.map((s) => s.heading)).not.toContain('Plataforma');
  });
});
