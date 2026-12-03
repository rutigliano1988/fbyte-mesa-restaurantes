import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { BRAND } from '@/config/brand';
import { toWinAnsi } from '@/lib/menu/qr-layout';
import type { DataDocument } from './data-document';

/** A4 en puntos, márgenes y tamaños de letra del PDF de los datos de un cliente. */
export const PAGE = { width: 595.28, height: 841.89, margin: 56 };
const SIZE = { title: 18, heading: 13, body: 10, footer: 8 };
const LEADING = 1.45;
const INDENT = 16;
const INK = rgb(10 / 255, 19 / 255, 48 / 255);
const MUTED = rgb(0.35, 0.35, 0.4);
const MISSING_CHARS_NOTICE = 'Algunos caracteres no se pueden mostrar en este PDF y aparecen como «?».';

/**
 * Texto para las fuentes estándar del PDF: los espacios raros (tabulador…) pasan a espacio y lo que WinAnsi no tiene
 * (otros alfabetos, emojis…) sale como «?», para que no desaparezca en silencio.
 */
function pdfText(text: string): string {
  return toWinAnsi(text.replace(/\s/g, ' '), '?');
}

/** ¿Hay algo que el PDF no puede escribir? Si lo hay, el texto sale distinto con «?» que quitándolo. */
function hasMissingChars(text: string): boolean {
  return pdfText(text) !== toWinAnsi(text.replace(/\s/g, ' '));
}

/**
 * Parte un párrafo en líneas que caben en maxWidth: por palabras y, si una palabra sola no cabe (un email largo),
 * por caracteres. Un párrafo vacío es una línea vacía.
 */
export function wrapText(text: string, measure: (text: string) => number, maxWidth: number): string[] {
  const words = text.split(' ').filter((w) => w !== '');
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    let rest = word;
    while (rest.length > 1 && measure(rest) > maxWidth) {
      let cut = rest.length - 1;
      while (cut > 1 && measure(rest.slice(0, cut)) > maxWidth) cut--;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    current = rest;
  }
  if (current) lines.push(current);
  return lines;
}

/** Escribe de arriba abajo y abre una página nueva cuando la siguiente línea no cabe. */
class Writer {
  page: PDFPage;
  y: number;

  constructor(private readonly doc: PDFDocument) {
    this.page = doc.addPage([PAGE.width, PAGE.height]);
    this.y = PAGE.height - PAGE.margin;
  }

  /** Cada párrafo (cada línea de `text`) partido a lo ancho; con sangría, más estrecho. */
  paragraph(text: string, font: PDFFont, size: number, opts: { indent?: boolean; gapBefore?: number } = {}) {
    const x = PAGE.margin + (opts.indent ? INDENT : 0);
    const width = PAGE.width - PAGE.margin - x;
    const lineHeight = size * LEADING;
    this.y -= opts.gapBefore ?? 0;
    for (const raw of text.split('\n')) {
      for (const lineText of wrapText(pdfText(raw), (t) => font.widthOfTextAtSize(t, size), width)) {
        if (this.y - lineHeight < PAGE.margin + SIZE.footer * 3) {
          this.page = this.doc.addPage([PAGE.width, PAGE.height]);
          this.y = PAGE.height - PAGE.margin;
        }
        this.y -= lineHeight;
        if (lineText) this.page.drawText(lineText, { x, y: this.y, size, font, color: INK });
      }
    }
  }
}

/**
 * PDF A4 legible con los datos de un cliente: título, presentación y apartados; varias páginas si hace falta. Si algo
 * sale como «?», lo avisa tras la presentación.
 */
export async function buildCustomerDataPdf(document: DataDocument): Promise<Uint8Array> {
  const texts = [document.title, ...document.intro, ...document.sections.flatMap((s) => [s.heading, ...s.lines.map((l) => l.text)])];
  const intro = texts.some(hasMissingChars) ? [...document.intro, MISSING_CHARS_NOTICE] : document.intro;
  const doc = await PDFDocument.create();
  doc.setTitle(pdfText(document.title));
  doc.setLanguage('es-ES');
  doc.setCreator(`${BRAND.productName} · ${BRAND.company}`);
  doc.setProducer(BRAND.productName);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  const w = new Writer(doc);
  w.paragraph(document.title, bold, SIZE.title);
  for (const [i, text] of intro.entries()) w.paragraph(text, regular, SIZE.body, { gapBefore: i === 0 ? 6 : 0 });
  for (const section of document.sections) {
    w.paragraph(section.heading, bold, SIZE.heading, { gapBefore: 14 });
    for (const [i, l] of section.lines.entries()) w.paragraph(l.text, regular, SIZE.body, { indent: l.indent, gapBefore: i === 0 ? 4 : 0 });
  }

  const pages = doc.getPages();
  for (const [i, page] of pages.entries()) {
    const footer = pdfText(`${document.title} · Página ${i + 1} de ${pages.length} · ${BRAND.productName}`);
    page.drawText(footer, { x: PAGE.margin, y: PAGE.margin - SIZE.footer * 2, size: SIZE.footer, font: regular, color: MUTED });
  }
  return doc.save();
}
