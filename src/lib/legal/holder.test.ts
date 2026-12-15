import { describe, expect, it } from 'vitest';
import { BRAND } from '@/config/brand';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { legalHolder } from './holder';

describe('titular de las páginas legales de la web de un restaurante', () => {
  it('un restaurante: su razón social, su CIF/NIF, su dirección y su contacto', () => {
    expect(legalHolder(SAMPLE_RESTAURANT)).toEqual({
      name: 'Taberna Pepe SL',
      taxLabel: null,
      taxId: 'B12345674',
      address: 'Calle Mayor 1, 28013 Madrid',
      email: 'hola@lataberna.es',
      phone: '910000000',
      isFbyte: false,
    });
  });

  it('sin razón social ni CIF: el nombre del restaurante y nada inventado', () => {
    const h = legalHolder({ ...SAMPLE_RESTAURANT, legalName: null, taxId: null });
    expect(h.name).toBe('La Taberna de Pepe');
    expect(h.taxId).toBeNull();
  });

  it('la demo: el titular es FByte, con su EIN, su domicilio y su contacto, porque el restaurante es inventado', () => {
    expect(legalHolder({ ...SAMPLE_RESTAURANT, isDemo: true })).toEqual({
      name: 'FByte Solutions LLC',
      taxLabel: 'EIN',
      taxId: '35-2988815',
      address: BRAND.legal.address,
      email: 'info@fbytesolutions.com',
      phone: '+34 621 328 110',
      isFbyte: true,
    });
  });
});
