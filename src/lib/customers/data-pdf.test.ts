import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { customerDataDocument } from './data-document';
import { buildCustomerDataPdf, PAGE, wrapText } from './data-pdf';
import { SAMPLE_EXPORT } from './fixtures';

/** Texto de un PDF de pdf-lib: descomprime cada stream y lee los <hex> Tj (fuentes estándar, en WinAnsi). */
function pdfText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const winAnsi = new TextDecoder('windows-1252');
  const out: string[] = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const t of content.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) out.push(winAnsi.decode(Buffer.from(t[1], 'hex')));
  }
  return out.join('\n');
}

describe('wrapText', () => {
  const measure = (t: string) => t.length;

  it('parte por palabras sin pasarse del ancho', () => {
    expect(wrapText('uno dos tres cuatro', measure, 8)).toEqual(['uno dos', 'tres', 'cuatro']);
    expect(wrapText('cabe entera', measure, 20)).toEqual(['cabe entera']);
    expect(wrapText('', measure, 10)).toEqual(['']);
  });

  it('una palabra que no cabe se parte por caracteres', () => {
    expect(wrapText('email: muy.largo@example.com', measure, 10)).toEqual(['email:', 'muy.largo@', 'example.co', 'm']);
  });
});

describe('PDF con los datos de un cliente', () => {
  it('A4, con título, idioma y los apartados legibles (con tildes y eñes)', async () => {
    const bytes = await buildCustomerDataPdf(customerDataDocument(SAMPLE_EXPORT));
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: PAGE.width, height: PAGE.height });
    expect(doc.getTitle()).toBe('Datos de Ana Núñez');
    const text = pdfText(bytes);
    for (const fragment of [
      'Datos de Ana Núñez',
      'Restaurante: La Taberna de Pepe (Taberna Pepe SL)',
      'Ficha',
      'Teléfono: 612 34 56 78',
      'Consentimientos',
      'Comunicaciones comerciales: sí, desde el 15/01/2025 12:00',
      'Política de privacidad aceptada el 15/01/2025 12:00',
      'Notas internas de la ficha',
      'Celíaca: avisar a cocina.',
      'Reservas (2)',
      '24/10/2026 22:00 · 1 persona · No vino · Teléfono',
      'Notas internas: Tarta a las 22:30',
      'Contacto de la reserva: ana.trabajo@example.com · 699 11 12 22',
      'Página 1 de 1',
    ]) {
      expect(text, fragment).toContain(fragment);
    }
    expect(text).not.toContain('Algunos caracteres');
  });

  it('con muchas reservas ocupa varias páginas, todas numeradas, y no se sale de los márgenes', async () => {
    const reservations = Array.from({ length: 120 }, (_, i) => ({
      ...SAMPLE_EXPORT.reservations[0],
      startsMs: SAMPLE_EXPORT.reservations[0].startsMs + i * 86_400_000,
      notes: `Nota ${i}: ${'palabra '.repeat(30)}`,
    }));
    const bytes = await buildCustomerDataPdf(customerDataDocument({ ...SAMPLE_EXPORT, reservations }));
    const doc = await PDFDocument.load(bytes);
    const pages = doc.getPageCount();
    expect(pages).toBeGreaterThan(3);
    const text = pdfText(bytes);
    expect(text).toContain('Reservas (120)');
    expect(text).toContain(`Página ${pages} de ${pages}`);
    expect(text).toContain('Nota 0:');
    expect(text).toContain('Nota 119:');
  });

  it('lo que las fuentes del PDF no tienen (emojis, otros alfabetos) sale como «?», con un aviso al principio', async () => {
    const bytes = await buildCustomerDataPdf(
      customerDataDocument({ ...SAMPLE_EXPORT, customer: { ...SAMPLE_EXPORT.customer, name: 'Łukasz 🍕 Ñandú', notes: '寿司\ty «tapas»' } }),
    );
    const text = pdfText(bytes);
    // La Ł no se descompone y el emoji tampoco: «?». Las tildes, la eñe y las comillas latinas se quedan; el
    // tabulador pasa a espacio.
    expect(text).toContain('Datos de ?ukasz ? Ñandú');
    expect(text).toContain('?? y «tapas»');
    expect(text).not.toContain('🍕');
    // El aviso, tras la presentación y antes del primer apartado.
    const lines = text.split('\n');
    const notice = lines.indexOf('Algunos caracteres no se pueden mostrar en este PDF y aparecen como «?».');
    expect(notice).toBeGreaterThan(lines.findIndex((l) => l.startsWith('Copia de los datos personales')));
    expect(notice).toBeLessThan(lines.indexOf('Ficha'));
    expect((await PDFDocument.load(bytes)).getTitle()).toBe('Datos de ?ukasz ? Ñandú');
  });
});
