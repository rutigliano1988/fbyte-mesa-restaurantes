/**
 * Procedencia de las fotos de la demo (src/lib/demo/assets/). La usa scripts/demo-photos.mts para descargarlas y
 * escribir CREDITOS.md. Sin imports: el script la carga tal cual.
 *
 * - stock: foto de Unsplash o Pexels (licencias gratuitas que permiten uso comercial sin atribución; la anotamos igual).
 * - generated: hecha por el script (el logo).
 * - placeholder: provisional, un color liso con el texto. Antes de publicar no puede quedar ninguna.
 */
export type PhotoSource =
  | {
      file: string;
      kind: 'stock';
      bank: 'Unsplash' | 'Pexels';
      author: string;
      /** Página de la foto en el banco. */
      page: string;
      /** Enlace directo a la imagen (images.unsplash.com o images.pexels.com). */
      download: string;
      license: 'Unsplash License' | 'Pexels License';
    }
  | { file: string; kind: 'generated'; note: string }
  | { file: string; kind: 'placeholder'; label: string };

export const PHOTO_SOURCES: readonly PhotoSource[] = [
  { file: 'logo.webp', kind: 'generated', note: 'Logo hecho por scripts/demo-photos.mts a partir de un SVG con el nombre.' },
  { file: 'portada.webp', kind: 'placeholder', label: 'Comedor de una casa de comidas, luz cálida' },
  { file: 'sala-1.webp', kind: 'placeholder', label: 'Barra de bar con tapas' },
  { file: 'sala-2.webp', kind: 'placeholder', label: 'Mesas de la sala preparadas' },
  { file: 'sala-3.webp', kind: 'placeholder', label: 'Terraza con mesas' },
  { file: 'sala-4.webp', kind: 'placeholder', label: 'Cocina: emplatando' },
  { file: 'sala-5.webp', kind: 'placeholder', label: 'Vino tinto y tapas en la mesa' },
  { file: 'plato-croquetas.webp', kind: 'placeholder', label: 'Croquetas' },
  { file: 'plato-bravas.webp', kind: 'placeholder', label: 'Patatas bravas' },
  { file: 'plato-tortilla.webp', kind: 'placeholder', label: 'Tortilla de patatas' },
  { file: 'plato-padron.webp', kind: 'placeholder', label: 'Pimientos de Padrón' },
  { file: 'plato-pulpo.webp', kind: 'placeholder', label: 'Pulpo a la gallega' },
  { file: 'plato-jamon.webp', kind: 'placeholder', label: 'Jamón ibérico' },
  { file: 'plato-gambas.webp', kind: 'placeholder', label: 'Gambas al ajillo' },
  { file: 'plato-rabo.webp', kind: 'placeholder', label: 'Rabo de toro' },
  { file: 'plato-torrija.webp', kind: 'placeholder', label: 'Torrija' },
  { file: 'plato-tarta-queso.webp', kind: 'placeholder', label: 'Tarta de queso' },
];
