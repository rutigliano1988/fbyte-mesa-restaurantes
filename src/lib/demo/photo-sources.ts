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
  {
    file: 'portada.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Martin Baron',
    page: 'https://unsplash.com/photos/modern-restaurant-interior-with-warm-lighting-and-seating-3QlfYs8VNc0',
    download: 'https://images.unsplash.com/photo-1777502286570-2725dff09ce5?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'sala-1.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Paul',
    page: 'https://unsplash.com/photos/a-bar-counter-filled-with-numerous-pintxos-and-people-O1R2Vdpo7hs',
    download: 'https://images.unsplash.com/photo-1781115650834-92048869f536?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'sala-2.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Guillaume DHALLUIN',
    page: 'https://unsplash.com/photos/a-formal-dining-room-with-set-tables-N1IlIbAjfzs',
    download: 'https://images.unsplash.com/photo-1770319675767-9e97855ef639?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'sala-3.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Donald Teel',
    page: 'https://unsplash.com/photos/outdoor-dining-tables-and-chairs-on-brick-patio-oc4XWKM9UPI',
    download: 'https://images.unsplash.com/photo-1773681092966-04cc821c6cea?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'sala-4.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Sebastian Coman Photography',
    page: 'https://unsplash.com/photos/person-putting-food-on-plate-cQbOSRpElxw',
    download: 'https://images.unsplash.com/photo-1577106263724-2c8e03bfe9cf?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'sala-5.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Fernanda Franca',
    page: 'https://unsplash.com/photos/a-glass-of-wine-and-some-bread-and-tomatoes-P-qfw3xxUH8',
    download: 'https://images.unsplash.com/photo-1721455430698-2fbd55a0d8b1?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-croquetas.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Div',
    page: 'https://unsplash.com/photos/a-white-plate-topped-with-four-fried-food-items-la8l6y8_AHg',
    download: 'https://images.unsplash.com/photo-1674480367370-4e4bd64eb3c5?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-bravas.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Theo',
    page: 'https://unsplash.com/photos/patatas-bravas-served-in-a-bowl-on-a-table-2uvIu7b6ArE',
    download: 'https://images.unsplash.com/photo-1748522474927-11ab380598db?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-tortilla.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'blackieshoot',
    page: 'https://unsplash.com/photos/a-close-up-of-a-piece-of-food-on-a-plate-z4CQtd07u5k',
    download: 'https://images.unsplash.com/photo-1639669794539-952631b44515?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-padron.webp',
    kind: 'stock',
    bank: 'Pexels',
    author: 'Gonzalo Guzmán García',
    page: 'https://www.pexels.com/photo/delicious-spanish-padron-peppers-on-plate-38681383/',
    download: 'https://images.pexels.com/photos/38681383/pexels-photo-38681383.jpeg?auto=compress&w=2000',
    license: 'Pexels License',
  },
  {
    file: 'plato-pulpo.webp',
    kind: 'stock',
    bank: 'Pexels',
    author: 'JESUS ADRIÁN SAAVEDRA',
    page: 'https://www.pexels.com/photo/spicy-octopus-dish-with-garlic-and-chili-37134210/',
    download: 'https://images.pexels.com/photos/37134210/pexels-photo-37134210.jpeg?auto=compress&w=2000',
    license: 'Pexels License',
  },
  {
    file: 'plato-jamon.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Jean-Jacques CHARLES',
    page: 'https://unsplash.com/photos/a-close-up-of-meat-being-cut-with-a-knife-kzJdFLlgXgM',
    download: 'https://images.unsplash.com/photo-1709790028365-d49ae1e20f53?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-gambas.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Durenne Loris',
    page: 'https://unsplash.com/photos/a-pan-of-food-aEHCeaGSgKA',
    download: 'https://images.unsplash.com/photo-1659951226926-a75791782250?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-rabo.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Dai López',
    page: 'https://unsplash.com/photos/a-bowl-of-food-71gD9JoiPQY',
    download: 'https://images.unsplash.com/photo-1667396702543-a239efa7a7f2?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-torrija.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'Vanesa conunaese',
    page: 'https://unsplash.com/photos/bread-on-white-ceramic-plate-0MXi2Ui8j38',
    download: 'https://images.unsplash.com/photo-1586628741499-470e8ad221bc?w=2000',
    license: 'Unsplash License',
  },
  {
    file: 'plato-tarta-queso.webp',
    kind: 'stock',
    bank: 'Unsplash',
    author: 'mahyar mirghasemi',
    page: 'https://unsplash.com/photos/a-piece-of-cheesecake-on-a-green-plate-z35wEXJ8kvA',
    download: 'https://images.unsplash.com/photo-1635327173758-85badf17f995?w=2000',
    license: 'Unsplash License',
  },
];
