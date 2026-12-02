import { describe, expect, it } from 'vitest';
import { customerDataDocument } from './data-document';
import { SAMPLE_EXPORT } from './fixtures';

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe('documento del derecho de acceso', () => {
  it('título, restaurante, fecha de generación y los cuatro apartados', () => {
    const doc = customerDataDocument(SAMPLE_EXPORT);
    expect(doc.title).toBe('Datos de Ana Núñez');
    expect(doc.intro).toEqual([
      'Restaurante: La Taberna de Pepe (Taberna Pepe SL)',
      'Generado el 02/12/2026 10:15',
      'Copia de los datos personales que el restaurante guarda de este cliente (derecho de acceso, art. 15 RGPD).',
    ]);
    expect(doc.sections.map((s) => s.heading)).toEqual(['Ficha', 'Consentimientos', 'Notas internas de la ficha', 'Reservas (2)']);
  });

  it('ficha con contacto, etiquetas y contadores', () => {
    expect(texts(customerDataDocument(SAMPLE_EXPORT).sections[0].lines)).toEqual([
      'Nombre: Ana Núñez',
      'Teléfono: 612 34 56 78',
      'Email: ana@example.com',
      'Etiquetas: VIP, Habitual',
      'Cliente desde: 15/01/2025',
      '3 visitas · 1 no-show · 0 cancelaciones',
      'Última visita: 24/10/2026',
    ]);
  });

  it('consentimientos: comercial con fecha y privacidad de cada reserva online', () => {
    expect(texts(customerDataDocument(SAMPLE_EXPORT).sections[1].lines)).toEqual([
      'Comunicaciones comerciales: sí, desde el 15/01/2025 12:00',
      'Política de privacidad aceptada el 15/01/2025 12:00 al reservar online para el 20/01/2025 21:00',
    ]);
    const none = customerDataDocument({
      ...SAMPLE_EXPORT,
      customer: { ...SAMPLE_EXPORT.customer, marketingOptIn: false, marketingOptInMs: null },
      reservations: [],
    });
    expect(texts(none.sections[1].lines)).toEqual([
      'Comunicaciones comerciales: no',
      'Política de privacidad: no consta que la aceptara en una reserva online.',
    ]);
  });

  it('notas internas (una línea por párrafo) y reservas de la más reciente a la más antigua, con sus notas', () => {
    const doc = customerDataDocument(SAMPLE_EXPORT);
    expect(texts(doc.sections[2].lines)).toEqual(['Prefiere la mesa del fondo.', 'Celíaca: avisar a cocina.']);
    expect(doc.sections[3].lines).toEqual([
      { text: '24/10/2026 22:00 · 1 persona · No vino · Teléfono' },
      { text: '20/01/2025 21:00 · 2 personas · Finalizada · Online' },
      { text: 'Notas del cliente: Cumpleaños', indent: true },
      { text: 'Notas internas: Tarta a las 22:30', indent: true },
    ]);
  });

  it('sin datos: guiones, «ninguna», «Sin notas.» y «Sin reservas.»; sin razón social, solo el nombre', () => {
    const doc = customerDataDocument({
      ...SAMPLE_EXPORT,
      restaurant: { ...SAMPLE_EXPORT.restaurant, legalName: null },
      customer: { ...SAMPLE_EXPORT.customer, phone: null, email: null, tags: [], notes: null, lastVisitMs: null },
      reservations: [],
    });
    expect(doc.intro[0]).toBe('Restaurante: La Taberna de Pepe');
    expect(texts(doc.sections[0].lines)).toContain('Teléfono: —');
    expect(texts(doc.sections[0].lines)).toContain('Email: —');
    expect(texts(doc.sections[0].lines)).toContain('Etiquetas: ninguna');
    expect(texts(doc.sections[0].lines)).toContain('Última visita: —');
    expect(texts(doc.sections[2].lines)).toEqual(['Sin notas.']);
    expect(doc.sections[3]).toEqual({ heading: 'Reservas (0)', lines: [{ text: 'Sin reservas.' }] });
  });
});
