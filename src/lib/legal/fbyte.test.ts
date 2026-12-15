import { describe, expect, it } from 'vitest';
import { BRAND } from '@/config/brand';
import { DPA_VERSION } from './dpa';
import { FBYTE_LEGAL_PAGES, fbyteCookieSections, fbyteLegalNoticeSections, fbytePrivacySections } from './fbyte';

const text = (sections: { heading: string; body: string }[]) => sections.map((s) => `${s.heading}\n${s.body}`).join('\n');

describe('páginas legales de FByte', () => {
  it('los datos de FByte: la LLC, su EIN, su domicilio, su teléfono y su email', () => {
    expect(BRAND.legal).toEqual({
      name: 'FByte Solutions LLC',
      taxIdLabel: 'EIN',
      taxId: '35-2988815',
      address: '1209 Mountain Road Pl NE, Ste N, Albuquerque, NM 87110, USA',
      phone: '+34 621 328 110',
      email: 'info@fbytesolutions.com',
    });
  });

  it('aviso legal con los datos LSSI de FByte', () => {
    const t = text(fbyteLegalNoticeSections());
    expect(t).toContain('LSSI-CE');
    expect(t).toContain(
      `${BRAND.productName} es un servicio de ${BRAND.company}: FByte Solutions LLC, con EIN 35-2988815, domicilio en 1209 Mountain Road Pl NE, Ste N, Albuquerque, NM 87110, USA, teléfono +34 621 328 110 y email info@fbytesolutions.com.`,
    );
    expect(t).not.toContain('PENDIENTE');
    expect(t).toContain('Se aplica la legislación española.');
  });

  it('privacidad de las cuentas del equipo: datos, finalidad, base legal, plazos, subencargados y derechos', () => {
    const t = text(fbytePrivacySections());
    for (const fact of [
      'Tu nombre y tu email',
      'Tu sesión',
      'Registros técnicos',
      'art. 6.1.b y 6.1.f RGPD',
      'Supabase (base de datos e inicio de sesión, UE), Vercel (alojamiento) y Resend (envío de emails)',
      'EE. UU.',
      'aepd.es',
      `escribiendo a ${BRAND.legal.email}`,
      'Los datos de los comensales los trata cada restaurante',
    ]) {
      expect(t, fact).toContain(fact);
    }
  });

  it('cookies: solo las técnicas de la sesión de Supabase', () => {
    const t = text(fbyteCookieSections());
    expect(t).toContain('«sb-»');
    expect(t).toContain('Ni cookies de análisis, ni de publicidad, ni de terceros.');
  });

  it('tres páginas, sin textos vacíos, y el contrato sigue en su versión (no cambia en el 5A)', () => {
    expect(FBYTE_LEGAL_PAGES.map((p) => p.href)).toEqual(['/legal/aviso-legal', '/legal/privacidad', '/legal/cookies']);
    for (const sections of [fbyteLegalNoticeSections(), fbytePrivacySections(), fbyteCookieSections()]) {
      for (const s of sections) {
        expect(s.heading.trim()).not.toBe('');
        for (const line of s.body.split('\n')) expect(line.trim(), s.heading).not.toBe('');
      }
    }
    expect(DPA_VERSION).toBe('2026-11-borrador');
  });
});
