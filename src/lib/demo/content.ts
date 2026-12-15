import type { Allergen, DishTag } from '@/lib/menu/codes';

/** Contenido fijo del restaurante de demostración «Casa Candela». Puro: lo usan el generador, las pruebas y los scripts. */

export const DEMO_SLUG = 'demo';
export const DEMO_TIMEZONE = 'Europe/Madrid';
export const DEMO_LOCALES = ['es', 'en', 'fr'] as const;
export type DemoText = { es: string; en: string; fr: string };

const t = (es: string, en: string, fr: string): DemoText => ({ es, en, fr });

export const DEMO_RESTAURANT = {
  name: 'Casa Candela',
  cuisine: 'Cocina española',
  priceRange: 2,
  addressLine: 'Calle de la Candela, 12',
  postalCode: '28012',
  city: 'Madrid',
  phone: '910000000',
  contactEmail: 'hola@casa-candela.invalid',
  accentColor: '#B4442B',
  legalName: 'Casa Candela (restaurante de demostración)',
  taxId: 'B00000000',
} as const;

export const DEMO_DESCRIPTIONS = t(
  'Casa de comidas de toda la vida en el centro de Madrid: tapas para compartir, raciones, guisos de cuchara y menú del día de martes a viernes. Cocina de mercado, sin prisas y con buena mesa.',
  'A classic Spanish eating house in central Madrid: tapas to share, sharing plates, slow-cooked stews and a set lunch menu from Tuesday to Friday. Market cooking, no rush, good company.',
  'Une maison de cuisine espagnole traditionnelle au cœur de Madrid : tapas à partager, assiettes, plats mijotés et menu du jour du mardi au vendredi. Cuisine du marché, sans se presser.',
);

/** Martes (2) a domingo (7); el lunes cierra. */
export const DEMO_OPEN_WEEKDAYS = [2, 3, 4, 5, 6, 7] as const;
/** Minutos desde medianoche; la cena pasa de medianoche (hasta las 00:30). */
export const DEMO_SERVICES = [
  { name: 'Comida', startMinute: 780, endMinute: 960 },
  { name: 'Cena', startMinute: 1230, endMinute: 1470 },
] as const;

export const DEMO_BOOKING_SETTINGS = {
  default_duration_min: 90,
  duration_rules: [
    { min_party: 1, max_party: 2, duration_min: 75 },
    { min_party: 5, max_party: 50, duration_min: 120 },
  ],
  min_advance_min: 60,
  max_advance_days: 60,
  max_online_party: 8,
  cancel_limit_hours: 2,
  auto_confirm: true,
  online_enabled: true,
  // Sin avisos al restaurante: su email es inventado (.invalid). Las reservas de visitantes reales sí avisan al comensal.
  notify_restaurant: false,
  notification_email: null,
} as const;

export const DEMO_ZONES = [
  { key: 'sala', name: 'Sala' },
  { key: 'terraza', name: 'Terraza' },
] as const;

export type DemoTable = { zone: 'sala' | 'terraza'; name: string; min: number; max: number; onlineBookable: boolean };
export const DEMO_TABLES: readonly DemoTable[] = [
  ...[1, 2, 3, 4].map((n) => ({ zone: 'sala' as const, name: `S${n}`, min: 1, max: 2, onlineBookable: true })),
  ...[5, 6, 7, 8].map((n) => ({ zone: 'sala' as const, name: `S${n}`, min: 2, max: 4, onlineBookable: true })),
  { zone: 'sala', name: 'S9', min: 4, max: 6, onlineBookable: true },
  { zone: 'sala', name: 'S10', min: 4, max: 6, onlineBookable: false },
  { zone: 'terraza', name: 'T1', min: 1, max: 2, onlineBookable: true },
  { zone: 'terraza', name: 'T2', min: 1, max: 2, onlineBookable: true },
  { zone: 'terraza', name: 'T3', min: 2, max: 4, onlineBookable: true },
  { zone: 'terraza', name: 'T4', min: 4, max: 6, onlineBookable: false },
];

export const DEMO_CARTA_NAMES = t('Carta', 'Menu', 'La carte');

export type DemoSectionKey = 'tapas' | 'raciones' | 'principales' | 'postres';
export const DEMO_SECTIONS: readonly { key: DemoSectionKey; names: DemoText }[] = [
  { key: 'tapas', names: t('Tapas', 'Tapas', 'Tapas') },
  { key: 'raciones', names: t('Raciones', 'Sharing plates', 'Assiettes à partager') },
  { key: 'principales', names: t('Principales', 'Mains', 'Plats') },
  { key: 'postres', names: t('Postres', 'Desserts', 'Desserts') },
];

export type DemoPrice = { kind: 'fixed' | 'market'; cents: number | null; labels?: DemoText };
export type DemoDish = {
  /** Clave estable; también el nombre de su foto (plato-<key>.webp). */
  key: string;
  section: DemoSectionKey;
  names: DemoText;
  descriptions: DemoText;
  allergens: Allergen[];
  tags: DishTag[];
  prices: DemoPrice[];
  photo?: boolean;
  unavailable?: boolean;
};

const TAPA = t('Tapa', 'Tapa', 'Tapa');
const RACION = t('Ración', 'Full plate', 'Portion');
const MEDIA = t('Media ración', 'Half plate', 'Demi-portion');
const one = (cents: number, labels?: DemoText): DemoPrice => ({ kind: 'fixed', cents, labels });

export const DEMO_DISHES: readonly DemoDish[] = [
  // Tapas (7)
  {
    key: 'croquetas', section: 'tapas', photo: true,
    names: t('Croquetas de jamón', 'Ham croquettes', 'Croquettes au jambon'),
    descriptions: t('Cremosas por dentro y crujientes por fuera, como las de casa.', 'Creamy inside, crispy outside, just like homemade.', 'Crémeuses à l’intérieur, croustillantes à l’extérieur, comme à la maison.'),
    allergens: ['gluten', 'milk', 'eggs'], tags: ['recommended'],
    prices: [one(650, t('Tapa (4 uds.)', 'Tapa (4 pcs)', 'Tapa (4 pièces)')), one(1100, t('Ración (8 uds.)', 'Plate (8 pcs)', 'Portion (8 pièces)'))],
  },
  {
    key: 'bravas', section: 'tapas', photo: true,
    names: t('Patatas bravas', 'Patatas bravas', 'Patatas bravas'),
    descriptions: t('Con nuestra salsa brava, que pica lo justo, y alioli.', 'With our house spicy sauce and aioli.', 'Avec notre sauce brava légèrement piquante et de l’aïoli.'),
    allergens: ['eggs'], tags: ['vegetarian', 'spicy'],
    prices: [one(450, TAPA), one(750, RACION)],
  },
  {
    key: 'tortilla', section: 'tapas', photo: true,
    names: t('Tortilla de patatas', 'Spanish potato omelette', 'Tortilla aux pommes de terre'),
    descriptions: t('Jugosa, con cebolla pochada.', 'Juicy, with slow-cooked onion.', 'Moelleuse, aux oignons fondants.'),
    allergens: ['eggs'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(350, t('Pincho', 'Slice', 'Part')), one(1400, t('Entera', 'Whole', 'Entière'))],
  },
  {
    key: 'padron', section: 'tapas', photo: true,
    names: t('Pimientos de Padrón', 'Padrón peppers', 'Piments de Padrón'),
    descriptions: t('Unos pican y otros no.', 'Some are hot, some are not.', 'Certains piquent, d’autres non.'),
    allergens: [], tags: ['vegan', 'gluten_free'],
    prices: [one(700)],
  },
  {
    key: 'boquerones', section: 'tapas',
    names: t('Boquerones en vinagre', 'Anchovies in vinegar', 'Anchois au vinaigre'),
    descriptions: t('Con ajo y perejil.', 'With garlic and parsley.', 'À l’ail et au persil.'),
    allergens: ['fish', 'sulphites'], tags: ['gluten_free'],
    prices: [one(400, TAPA), one(850, RACION)],
  },
  {
    key: 'berenjenas', section: 'tapas',
    names: t('Berenjenas con miel de caña', 'Fried aubergine with cane honey', 'Aubergines frites au miel de canne'),
    descriptions: t('Fritas, con miel de caña y sésamo tostado.', 'Fried, with cane honey and toasted sesame.', 'Frites, au miel de canne et au sésame grillé.'),
    allergens: ['gluten', 'sesame'], tags: ['vegetarian'],
    prices: [one(850)],
  },
  {
    key: 'altramuces', section: 'tapas',
    names: t('Altramuces aliñados', 'Marinated lupin beans', 'Lupins marinés'),
    descriptions: t('El aperitivo de siempre, con comino y pimentón.', 'The classic bar snack, with cumin and paprika.', 'L’apéritif de toujours, au cumin et au paprika.'),
    allergens: ['lupin'], tags: ['vegan', 'gluten_free'],
    prices: [one(300)],
  },
  // Raciones (6)
  {
    key: 'pulpo', section: 'raciones', photo: true,
    names: t('Pulpo a la gallega', 'Galician-style octopus', 'Poulpe à la galicienne'),
    descriptions: t('Con cachelos, aceite de oliva y pimentón de la Vera.', 'With boiled potatoes, olive oil and smoked paprika.', 'Avec pommes de terre, huile d’olive et paprika fumé.'),
    allergens: ['molluscs'], tags: ['gluten_free', 'recommended'],
    prices: [one(1050, MEDIA), one(1850, RACION)],
  },
  {
    key: 'calamares', section: 'raciones',
    names: t('Calamares a la andaluza', 'Andalusian-style fried squid', 'Calamars frits à l’andalouse'),
    descriptions: t('Enharinados y fritos al momento, con limón.', 'Dusted in flour and fried to order, with lemon.', 'Farinés et frits minute, avec du citron.'),
    allergens: ['molluscs', 'gluten'], tags: [],
    prices: [one(1250)],
  },
  {
    key: 'jamon', section: 'raciones', photo: true,
    names: t('Jamón ibérico de bellota', 'Acorn-fed Iberian ham', 'Jambon ibérique de bellota'),
    descriptions: t('Cortado a cuchillo.', 'Hand-carved.', 'Tranché au couteau.'),
    allergens: [], tags: ['gluten_free'],
    prices: [one(1200, MEDIA), one(2200, RACION)],
  },
  {
    key: 'ensaladilla', section: 'raciones',
    names: t('Ensaladilla rusa', 'Russian salad', 'Salade russe'),
    descriptions: t('Con ventresca de atún y mayonesa casera.', 'With tuna belly and homemade mayonnaise.', 'Au ventrèche de thon et à la mayonnaise maison.'),
    allergens: ['eggs', 'fish'], tags: ['gluten_free'],
    prices: [one(400, TAPA), one(900, RACION)],
  },
  {
    key: 'gambas', section: 'raciones', photo: true,
    names: t('Gambas al ajillo', 'Garlic prawns', 'Crevettes à l’ail'),
    descriptions: t('En cazuela de barro, con guindilla.', 'Sizzling in a clay pot, with chilli.', 'En cassolette, au piment.'),
    allergens: ['crustaceans'], tags: ['gluten_free', 'spicy'],
    prices: [one(1350)],
  },
  {
    key: 'tataki', section: 'raciones',
    names: t('Tataki de atún rojo', 'Bluefin tuna tataki', 'Tataki de thon rouge'),
    descriptions: t('Marcado a la plancha, con salsa de soja y sésamo.', 'Seared, with soy sauce and sesame.', 'Snacké, à la sauce soja et au sésame.'),
    allergens: ['fish', 'soy', 'sesame', 'gluten'], tags: ['new'],
    prices: [one(1650)],
  },
  // Principales (7)
  {
    key: 'rabo', section: 'principales', photo: true,
    names: t('Rabo de toro', 'Oxtail stew', 'Queue de taureau mijotée'),
    descriptions: t('Guisado a fuego lento con vino tinto.', 'Slow-braised in red wine.', 'Mijotée longuement au vin rouge.'),
    allergens: ['celery', 'sulphites'], tags: ['recommended'],
    prices: [one(1950)],
  },
  {
    key: 'merluza', section: 'principales',
    names: t('Merluza a la vasca', 'Basque-style hake', 'Merlu à la basque'),
    descriptions: t('En salsa verde con almejas.', 'In green sauce with clams.', 'En sauce verte aux palourdes.'),
    allergens: ['fish', 'molluscs', 'gluten'], tags: [],
    prices: [one(1800)],
  },
  {
    key: 'secreto', section: 'principales',
    names: t('Secreto ibérico', 'Iberian pork «secreto»', 'Secreto ibérique'),
    descriptions: t('A la brasa, con patatas y salsa de mostaza antigua.', 'Chargrilled, with potatoes and wholegrain mustard sauce.', 'Grillé, avec pommes de terre et sauce à la moutarde à l’ancienne.'),
    allergens: ['mustard', 'milk'], tags: ['gluten_free'],
    prices: [one(1750)],
  },
  {
    key: 'arroz-negro', section: 'principales',
    names: t('Arroz negro', 'Black rice', 'Riz noir'),
    descriptions: t('Con sepia y alioli. Mínimo dos personas.', 'With cuttlefish and aioli. Minimum two people.', 'À la seiche et à l’aïoli. Deux personnes minimum.'),
    allergens: ['molluscs', 'crustaceans', 'fish', 'eggs'], tags: ['gluten_free'],
    prices: [one(1600, t('Por persona', 'Per person', 'Par personne'))],
  },
  {
    key: 'lubina', section: 'principales',
    names: t('Lubina a la espalda', 'Butterflied sea bass', 'Bar ouvert grillé'),
    descriptions: t('A la plancha, con refrito de ajos.', 'Grilled, with garlic and olive oil.', 'Grillé, à l’ail et à l’huile d’olive.'),
    allergens: ['fish'], tags: ['gluten_free'],
    prices: [{ kind: 'market', cents: null }],
  },
  {
    key: 'pisto', section: 'principales',
    names: t('Pisto con huevo', 'Spanish ratatouille with egg', 'Pisto à l’œuf'),
    descriptions: t('Pisto de la huerta con huevo frito.', 'Garden vegetable pisto with a fried egg.', 'Légumes du potager mijotés et œuf au plat.'),
    allergens: ['eggs'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(1250)],
  },
  {
    key: 'albondigas', section: 'principales', unavailable: true,
    names: t('Albóndigas en salsa', 'Meatballs in sauce', 'Boulettes en sauce'),
    descriptions: t('De ternera y cerdo, con patatas fritas.', 'Beef and pork, with chips.', 'Bœuf et porc, avec des frites.'),
    allergens: ['gluten', 'eggs', 'milk', 'celery'], tags: ['new'],
    prices: [one(1300)],
  },
  // Postres (6)
  {
    key: 'torrija', section: 'postres', photo: true,
    names: t('Torrija', 'Spanish-style French toast', 'Torrija (pain perdu espagnol)'),
    descriptions: t('Caramelizada, con helado de vainilla.', 'Caramelised, with vanilla ice cream.', 'Caramélisée, avec une glace à la vanille.'),
    allergens: ['gluten', 'milk', 'eggs'], tags: ['recommended'],
    prices: [one(600)],
  },
  {
    key: 'flan', section: 'postres',
    names: t('Flan de huevo', 'Egg custard', 'Flan aux œufs'),
    descriptions: t('Con nata montada.', 'With whipped cream.', 'Avec de la crème fouettée.'),
    allergens: ['eggs', 'milk'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(500)],
  },
  {
    key: 'tarta-queso', section: 'postres', photo: true,
    names: t('Tarta de queso', 'Baked cheesecake', 'Gâteau au fromage'),
    descriptions: t('Al horno, cremosa por dentro.', 'Baked, creamy in the middle.', 'Cuit au four, crémeux à cœur.'),
    allergens: ['milk', 'eggs', 'gluten'], tags: ['vegetarian'],
    prices: [one(650)],
  },
  {
    key: 'arroz-con-leche', section: 'postres',
    names: t('Arroz con leche', 'Rice pudding', 'Riz au lait'),
    descriptions: t('Con canela y piel de limón.', 'With cinnamon and lemon zest.', 'À la cannelle et au zeste de citron.'),
    allergens: ['milk'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(500)],
  },
  {
    key: 'tarta-santiago', section: 'postres',
    names: t('Tarta de Santiago', 'Santiago almond cake', 'Gâteau de Saint-Jacques'),
    descriptions: t('De almendra, sin harina.', 'Almond cake, flourless.', 'Aux amandes, sans farine.'),
    allergens: ['nuts', 'eggs'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(550)],
  },
  {
    key: 'helado-turron', section: 'postres',
    names: t('Helado de turrón', 'Turrón ice cream', 'Glace au touron'),
    descriptions: t('Con crujiente de cacahuete.', 'With peanut crunch.', 'Avec un croquant de cacahuète.'),
    allergens: ['milk', 'nuts', 'peanuts'], tags: ['vegetarian'],
    prices: [one(550)],
  },
];

export type DemoInlineItem = { names: DemoText; allergens: Allergen[] };
export const DEMO_DAILY_MENU = {
  names: t('Menú del día', 'Set lunch menu', 'Menu du jour'),
  includes: t('Primero, segundo, postre, pan y bebida (o café).', 'Starter, main, dessert, bread and a drink (or coffee).', 'Entrée, plat, dessert, pain et boisson (ou café).'),
  priceCents: 1450,
  // De martes a viernes: el lunes la casa cierra.
  weekdays: [2, 3, 4, 5],
  startMinute: 780,
  endMinute: 960,
  sections: [
    {
      names: t('Primeros', 'Starters', 'Entrées'),
      items: [
        { names: t('Salmorejo cordobés', 'Cold tomato cream (salmorejo)', 'Salmorejo (crème froide de tomate)'), allergens: ['gluten', 'eggs'] },
        { names: t('Lentejas estofadas', 'Lentil stew', 'Lentilles mijotées'), allergens: ['celery'] },
        { names: t('Ensalada mixta', 'Mixed salad', 'Salade composée'), allergens: ['eggs', 'fish'] },
      ],
    },
    {
      names: t('Segundos', 'Mains', 'Plats'),
      items: [
        { names: t('Pollo al ajillo', 'Garlic chicken', 'Poulet à l’ail'), allergens: [] },
        { names: t('Bacalao con tomate', 'Cod in tomato sauce', 'Morue à la tomate'), allergens: ['fish', 'gluten'] },
        { names: t('Carrillera al vino tinto', 'Pork cheek in red wine', 'Joue de porc au vin rouge'), allergens: ['celery', 'sulphites'] },
      ],
    },
    {
      names: t('Postre', 'Dessert', 'Dessert'),
      items: [
        { names: t('Fruta del tiempo', 'Seasonal fruit', 'Fruit de saison'), allergens: [] },
        { names: t('Flan de huevo', 'Egg custard', 'Flan aux œufs'), allergens: ['eggs', 'milk'] },
      ],
    },
  ] as { names: DemoText; items: DemoInlineItem[] }[],
} as const;

/** Galería de la mini-web: archivos de src/lib/demo/assets/ (sala-1.webp …). */
export const DEMO_GALLERY = ['sala-1', 'sala-2', 'sala-3', 'sala-4', 'sala-5'] as const;

export const FIRST_NAMES = [
  'Lucía', 'Hugo', 'Martina', 'Mateo', 'Sofía', 'Leo', 'Julia', 'Daniel', 'Paula', 'Álvaro',
  'Carmen', 'Pablo', 'Elena', 'Manuel', 'Valeria', 'Javier', 'Alba', 'Diego', 'Noa', 'Adrián',
  'Irene', 'Sergio', 'Claudia', 'Marcos', 'Laura', 'Raúl', 'Marta', 'Iván', 'Sara', 'Andrés',
] as const;

export const LAST_NAMES = [
  'García', 'Fernández', 'González', 'Rodríguez', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Martín',
  'Jiménez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Alonso', 'Gutiérrez',
  'Navarro', 'Torres', 'Domínguez', 'Vázquez', 'Ramos', 'Gil', 'Ramírez', 'Serrano', 'Blanco', 'Molina',
] as const;

export const RESERVATION_NOTES = [
  'Celebramos un cumpleaños.',
  'Venimos con carrito de bebé.',
  'Una persona es celíaca.',
  'Si puede ser, mesa tranquila.',
  'Llegaremos unos minutos tarde.',
] as const;

/** Notas de la ficha de algunos clientes, por su número. */
export const CUSTOMER_NOTES: Readonly<Record<number, string>> = {
  0: 'Le gusta la mesa de la ventana.',
  5: 'Alergia al marisco.',
  12: 'Siempre pide el rabo de toro.',
  59: 'Avisar al confirmar: suele llegar tarde.',
};
