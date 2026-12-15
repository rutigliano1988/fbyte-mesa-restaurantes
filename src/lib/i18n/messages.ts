import type { Allergen, DishTag } from '@/lib/menu/codes';
import type { Locale } from './locales';

/** Textos de la interfaz pública (mini-web y carta). Los textos del restaurante los escribe el restaurante. */
export type PublicMessages = {
  directions: string;
  viewMap: string;
  mapNotice: string;
  mapTitle: (name: string) => string;
  about: string;
  gallery: string;
  hours: string;
  closed: string;
  noHours: string;
  /** Lunes … domingo. */
  weekdays: readonly [string, string, string, string, string, string, string];
  upcoming: string;
  closedOn: (from: string, to: string) => string;
  specialOn: (from: string, to: string) => string;
  contact: string;
  address: string;
  phone: string;
  call: string;
  email: string;
  website: string;
  social: string;
  language: string;
  price: string;
  legalNotice: string;
  legalSpanishOnly: string;
  backToRestaurant: string;
  notFoundTitle: string;
  notFoundText: (product: string) => string;
  poweredBy: (product: string, company: string) => string;
  logoAlt: (name: string) => string;
  coverAlt: (name: string) => string;
  photoAlt: (name: string, n: number) => string;
  // Hito 3: carta
  viewMenu: string;
  menuTitle: (name: string) => string;
  menuTabs: string;
  menuIndex: string;
  menuEmpty: string;
  dailyMenu: string;
  specialMenu: string;
  menuIncludes: string;
  viewDailyMenu: string;
  /** En el orden de ALLERGENS. */
  allergens: Record<Allergen, string>;
  /** En el orden de DISH_TAGS. */
  tags: Record<DishTag, string>;
  allergensLabel: string;
  marketPrice: string;
  marketPriceTitle: string;
  perKg: string;
  per100g: string;
  vatIncluded: string;
  allergenDisclaimer: string;
  askStaffAllergens: string;
  unavailable: string;
  filterTitle: string;
  filterIntro: string;
  filterHidden: (n: number) => string;
  filterClear: string;
  filterAllHidden: string;
  dishPhotoAlt: (dish: string) => string;
  enlargePhoto: (dish: string) => string;
  closePhoto: string;
  /** Hito 6A: aviso en todas las páginas públicas del restaurante de demostración. */
  demoBanner: string;
};

const es: PublicMessages = {
  directions: 'Cómo llegar',
  viewMap: 'Ver mapa',
  mapNotice: 'El mapa lo carga Google Maps, que puede usar cookies.',
  mapTitle: (name) => `Mapa de ${name}`,
  about: 'Sobre nosotros',
  gallery: 'Fotos',
  hours: 'Horario',
  closed: 'Cerrado',
  noHours: 'Consulta el horario con el restaurante.',
  weekdays: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
  upcoming: 'Próximos cierres y horarios especiales',
  closedOn: (from, to) => (from === to ? `Cerrado el ${from}` : `Cerrado del ${from} al ${to}`),
  specialOn: (from, to) => (from === to ? `Horario especial el ${from}` : `Horario especial del ${from} al ${to}`),
  contact: 'Contacto',
  address: 'Dirección',
  phone: 'Teléfono',
  call: 'Llamar',
  email: 'Email',
  website: 'Web',
  social: 'Síguenos',
  language: 'Idioma',
  price: 'Precio',
  legalNotice: 'Aviso legal',
  legalSpanishOnly: '',
  backToRestaurant: 'Volver a la web del restaurante',
  notFoundTitle: 'Este restaurante no está disponible',
  notFoundText: (p) => `Puede que la dirección esté mal escrita o que el restaurante ya no esté en ${p}.`,
  poweredBy: (product, company) => `Reservas y menú con ${product} · ${company}`,
  logoAlt: (name) => `Logo de ${name}`,
  coverAlt: (name) => `Foto de ${name}`,
  photoAlt: (name, n) => `Foto ${n} de ${name}`,
  viewMenu: 'Ver carta',
  menuTitle: (name) => `Carta de ${name}`,
  menuTabs: 'Cartas',
  menuIndex: 'Categorías',
  menuEmpty: 'Ahora mismo no hay ninguna carta disponible. Vuelve a mirar más tarde.',
  dailyMenu: 'Menú del día',
  specialMenu: 'Menú especial',
  menuIncludes: 'Incluye',
  viewDailyMenu: 'Ver el menú',
  allergens: {
    gluten: 'Gluten',
    crustaceans: 'Crustáceos',
    eggs: 'Huevos',
    fish: 'Pescado',
    peanuts: 'Cacahuetes',
    soy: 'Soja',
    milk: 'Leche',
    nuts: 'Frutos de cáscara',
    celery: 'Apio',
    mustard: 'Mostaza',
    sesame: 'Sésamo',
    sulphites: 'Sulfitos',
    lupin: 'Altramuces',
    molluscs: 'Moluscos',
  },
  tags: {
    vegan: 'Vegano',
    vegetarian: 'Vegetariano',
    gluten_free: 'Sin gluten',
    spicy: 'Picante',
    new: 'Novedad',
    recommended: 'Recomendado',
  },
  allergensLabel: 'Alérgenos',
  marketPrice: 'S/M',
  marketPriceTitle: 'Según mercado',
  perKg: '/kg',
  per100g: '/100\u00a0g',
  vatIncluded: 'Precios con IVA incluido',
  allergenDisclaimer:
    'Esta información es orientativa. Si tienes una alergia o intolerancia, confírmalo con el personal antes de pedir.',
  askStaffAllergens: 'Pregunta al personal por los alérgenos',
  unavailable: 'Agotado',
  filterTitle: 'Filtrar por alérgenos',
  filterIntro: 'Marca lo que no puedes tomar y ocultamos los platos que lo llevan.',
  filterHidden: (n) =>
    n === 0 ? 'Ningún plato queda oculto por tu filtro.' : n === 1 ? 'Hay 1 plato oculto por tu filtro.' : `Hay ${n} platos ocultos por tu filtro.`,
  filterClear: 'Quitar el filtro',
  filterAllHidden: 'Ningún plato de esta carta encaja con tu filtro.',
  dishPhotoAlt: (dish) => `Foto de ${dish}`,
  enlargePhoto: (dish) => `Ampliar la foto de ${dish}`,
  closePhoto: 'Cerrar',
  demoBanner: 'Restaurante de demostración: los datos son inventados.',
};

const en: PublicMessages = {
  directions: 'Get directions',
  viewMap: 'Show map',
  mapNotice: 'The map is loaded from Google Maps, which may use cookies.',
  mapTitle: (name) => `Map of ${name}`,
  about: 'About us',
  gallery: 'Photos',
  hours: 'Opening hours',
  closed: 'Closed',
  noHours: 'Please ask the restaurant for its opening hours.',
  weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  upcoming: 'Upcoming closures and special hours',
  closedOn: (from, to) => (from === to ? `Closed on ${from}` : `Closed from ${from} to ${to}`),
  specialOn: (from, to) => (from === to ? `Special hours on ${from}` : `Special hours from ${from} to ${to}`),
  contact: 'Contact',
  address: 'Address',
  phone: 'Phone',
  call: 'Call',
  email: 'Email',
  website: 'Website',
  social: 'Follow us',
  language: 'Language',
  price: 'Price',
  legalNotice: 'Legal notice',
  legalSpanishOnly: 'This legal notice is only available in Spanish.',
  backToRestaurant: 'Back to the restaurant',
  notFoundTitle: 'This restaurant is not available',
  notFoundText: (p) => `The address may be mistyped, or the restaurant may no longer be on ${p}.`,
  poweredBy: (product, company) => `Bookings and menu by ${product} · ${company}`,
  logoAlt: (name) => `${name} logo`,
  coverAlt: (name) => `Photo of ${name}`,
  photoAlt: (name, n) => `Photo ${n} of ${name}`,
  viewMenu: 'View menu',
  menuTitle: (name) => `${name} menu`,
  menuTabs: 'Menus',
  menuIndex: 'Categories',
  menuEmpty: 'There is no menu available right now. Please check again later.',
  dailyMenu: 'Menu of the day',
  specialMenu: 'Special menu',
  menuIncludes: 'Includes',
  viewDailyMenu: 'See the menu',
  allergens: {
    gluten: 'Gluten',
    crustaceans: 'Crustaceans',
    eggs: 'Eggs',
    fish: 'Fish',
    peanuts: 'Peanuts',
    soy: 'Soy',
    milk: 'Milk',
    nuts: 'Tree nuts',
    celery: 'Celery',
    mustard: 'Mustard',
    sesame: 'Sesame',
    sulphites: 'Sulphites',
    lupin: 'Lupin',
    molluscs: 'Molluscs',
  },
  tags: {
    vegan: 'Vegan',
    vegetarian: 'Vegetarian',
    gluten_free: 'Gluten-free',
    spicy: 'Spicy',
    new: 'New',
    recommended: 'Recommended',
  },
  allergensLabel: 'Allergens',
  marketPrice: 'Market price',
  marketPriceTitle: 'Market price',
  perKg: '/kg',
  per100g: '/100\u00a0g',
  vatIncluded: 'Prices include VAT',
  allergenDisclaimer:
    'This information is for guidance only. If you have an allergy or intolerance, please check with our staff before ordering.',
  askStaffAllergens: 'Ask our staff about allergens',
  unavailable: 'Sold out',
  filterTitle: 'Filter by allergens',
  filterIntro: 'Tick what you can’t eat and we’ll hide the dishes that contain it.',
  filterHidden: (n) =>
    n === 0 ? 'No dishes are hidden by your filter.' : n === 1 ? '1 dish hidden by your filter.' : `${n} dishes hidden by your filter.`,
  filterClear: 'Clear filter',
  filterAllHidden: 'No dish on this menu matches your filter.',
  dishPhotoAlt: (dish) => `Photo of ${dish}`,
  enlargePhoto: (dish) => `Enlarge the photo of ${dish}`,
  closePhoto: 'Close',
  demoBanner: 'Demo restaurant: all the data is made up.',
};

const ca: PublicMessages = {
  directions: 'Com arribar-hi',
  viewMap: 'Veure el mapa',
  mapNotice: 'El mapa el carrega Google Maps, que pot fer servir galetes.',
  mapTitle: (name) => `Mapa de ${name}`,
  about: 'Qui som',
  gallery: 'Fotos',
  hours: 'Horari',
  closed: 'Tancat',
  noHours: 'Consulta l’horari amb el restaurant.',
  weekdays: ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres', 'Dissabte', 'Diumenge'],
  upcoming: 'Propers tancaments i horaris especials',
  closedOn: (from, to) => (from === to ? `Tancat el ${from}` : `Tancat del ${from} al ${to}`),
  specialOn: (from, to) => (from === to ? `Horari especial el ${from}` : `Horari especial del ${from} al ${to}`),
  contact: 'Contacte',
  address: 'Adreça',
  phone: 'Telèfon',
  call: 'Trucar',
  email: 'Correu electrònic',
  website: 'Web',
  social: 'Segueix-nos',
  language: 'Idioma',
  price: 'Preu',
  legalNotice: 'Avís legal',
  legalSpanishOnly: 'Aquest avís legal només està disponible en castellà.',
  backToRestaurant: 'Tornar al web del restaurant',
  notFoundTitle: 'Aquest restaurant no està disponible',
  notFoundText: (p) => `Pot ser que l'adreça estigui mal escrita o que el restaurant ja no sigui a ${p}.`,
  poweredBy: (product, company) => `Reserves i carta amb ${product} · ${company}`,
  logoAlt: (name) => `Logotip de ${name}`,
  coverAlt: (name) => `Foto de ${name}`,
  photoAlt: (name, n) => `Foto ${n} de ${name}`,
  viewMenu: 'Veure la carta',
  menuTitle: (name) => `Carta de ${name}`,
  menuTabs: 'Cartes',
  menuIndex: 'Categories',
  menuEmpty: 'Ara mateix no hi ha cap carta disponible. Torna-hi a mirar més tard.',
  dailyMenu: 'Menú del dia',
  specialMenu: 'Menú especial',
  menuIncludes: 'Inclou',
  viewDailyMenu: 'Veure el menú',
  allergens: {
    gluten: 'Gluten',
    crustaceans: 'Crustacis',
    eggs: 'Ous',
    fish: 'Peix',
    peanuts: 'Cacauets',
    soy: 'Soja',
    milk: 'Llet',
    nuts: 'Fruits de closca',
    celery: 'Api',
    mustard: 'Mostassa',
    sesame: 'Sèsam',
    sulphites: 'Sulfits',
    lupin: 'Tramussos',
    molluscs: 'Mol·luscs',
  },
  tags: {
    vegan: 'Vegà',
    vegetarian: 'Vegetarià',
    gluten_free: 'Sense gluten',
    spicy: 'Picant',
    new: 'Novetat',
    recommended: 'Recomanat',
  },
  allergensLabel: 'Al·lèrgens',
  marketPrice: 'S/M',
  marketPriceTitle: 'Segons mercat',
  perKg: '/kg',
  per100g: '/100\u00a0g',
  vatIncluded: 'Preus amb IVA inclòs',
  allergenDisclaimer:
    'Aquesta informació és orientativa. Si tens una al·lèrgia o intolerància, confirma-ho amb el personal abans de demanar.',
  askStaffAllergens: 'Pregunta al personal pels al·lèrgens',
  unavailable: 'Exhaurit',
  filterTitle: 'Filtra per al·lèrgens',
  filterIntro: 'Marca el que no pots prendre i amagarem els plats que ho porten.',
  filterHidden: (n) =>
    n === 0 ? 'Cap plat no queda amagat pel teu filtre.' : n === 1 ? 'Hi ha 1 plat amagat pel teu filtre.' : `Hi ha ${n} plats amagats pel teu filtre.`,
  filterClear: 'Treu el filtre',
  filterAllHidden: 'Cap plat d’aquesta carta encaixa amb el teu filtre.',
  dishPhotoAlt: (dish) => `Foto de ${dish}`,
  enlargePhoto: (dish) => `Amplia la foto de ${dish}`,
  closePhoto: 'Tanca',
  demoBanner: 'Restaurant de demostració: les dades són inventades.',
};

const fr: PublicMessages = {
  directions: 'Itinéraire',
  viewMap: 'Voir le plan',
  mapNotice: 'La carte est chargée depuis Google Maps, qui peut utiliser des cookies.',
  mapTitle: (name) => `Plan de ${name}`,
  about: 'À propos',
  gallery: 'Photos',
  hours: 'Horaires',
  closed: 'Fermé',
  noHours: 'Renseignez-vous auprès du restaurant pour les horaires.',
  weekdays: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'],
  upcoming: 'Prochaines fermetures et horaires spéciaux',
  closedOn: (from, to) => (from === to ? `Fermé le ${from}` : `Fermé du ${from} au ${to}`),
  specialOn: (from, to) => (from === to ? `Horaires spéciaux le ${from}` : `Horaires spéciaux du ${from} au ${to}`),
  contact: 'Contact',
  address: 'Adresse',
  phone: 'Téléphone',
  call: 'Appeler',
  email: 'E-mail',
  website: 'Site web',
  social: 'Suivez-nous',
  language: 'Langue',
  price: 'Prix',
  legalNotice: 'Mentions légales',
  legalSpanishOnly: 'Ces mentions légales ne sont disponibles qu’en espagnol.',
  backToRestaurant: 'Retour au restaurant',
  notFoundTitle: "Ce restaurant n'est pas disponible",
  notFoundText: (p) => `L'adresse est peut-être mal saisie, ou le restaurant n'est plus sur ${p}.`,
  poweredBy: (product, company) => `Réservations et menu avec ${product} · ${company}`,
  logoAlt: (name) => `Logo de ${name}`,
  coverAlt: (name) => `Photo de ${name}`,
  photoAlt: (name, n) => `Photo ${n} de ${name}`,
  viewMenu: 'Voir la carte',
  menuTitle: (name) => `Carte de ${name}`,
  menuTabs: 'Cartes',
  menuIndex: 'Catégories',
  menuEmpty: 'Aucune carte n’est disponible pour le moment. Revenez un peu plus tard.',
  dailyMenu: 'Menu du jour',
  specialMenu: 'Menu spécial',
  menuIncludes: 'Comprend',
  viewDailyMenu: 'Voir le menu',
  allergens: {
    gluten: 'Gluten',
    crustaceans: 'Crustacés',
    eggs: 'Œufs',
    fish: 'Poisson',
    peanuts: 'Arachides',
    soy: 'Soja',
    milk: 'Lait',
    nuts: 'Fruits à coque',
    celery: 'Céleri',
    mustard: 'Moutarde',
    sesame: 'Sésame',
    sulphites: 'Sulfites',
    lupin: 'Lupin',
    molluscs: 'Mollusques',
  },
  tags: {
    vegan: 'Végan',
    vegetarian: 'Végétarien',
    gluten_free: 'Sans gluten',
    spicy: 'Épicé',
    new: 'Nouveauté',
    recommended: 'Recommandé',
  },
  allergensLabel: 'Allergènes',
  marketPrice: 'Prix du marché',
  marketPriceTitle: 'Prix du marché',
  perKg: '/kg',
  per100g: '/100\u00a0g',
  vatIncluded: 'Prix TVA incluse',
  allergenDisclaimer:
    'Ces informations sont données à titre indicatif. Si vous avez une allergie ou une intolérance, vérifiez auprès du personnel avant de commander.',
  askStaffAllergens: 'Renseignez-vous auprès du personnel sur les allergènes',
  unavailable: 'Épuisé',
  filterTitle: 'Filtrer par allergènes',
  filterIntro: 'Cochez ce que vous ne pouvez pas manger et nous masquerons les plats qui en contiennent.',
  filterHidden: (n) =>
    n === 0 ? 'Aucun plat n’est masqué par votre filtre.' : n === 1 ? '1 plat masqué par votre filtre.' : `${n} plats masqués par votre filtre.`,
  filterClear: 'Retirer le filtre',
  filterAllHidden: 'Aucun plat de cette carte ne correspond à votre filtre.',
  dishPhotoAlt: (dish) => `Photo de ${dish}`,
  enlargePhoto: (dish) => `Agrandir la photo de ${dish}`,
  closePhoto: 'Fermer',
  demoBanner: 'Restaurant de démonstration : les données sont fictives.',
};

const de: PublicMessages = {
  directions: 'Route planen',
  viewMap: 'Karte anzeigen',
  mapNotice: 'Die Karte wird von Google Maps geladen, das Cookies verwenden kann.',
  mapTitle: (name) => `Karte von ${name}`,
  about: 'Über uns',
  gallery: 'Fotos',
  hours: 'Öffnungszeiten',
  closed: 'Geschlossen',
  noHours: 'Bitte fragen Sie das Restaurant nach den Öffnungszeiten.',
  weekdays: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  upcoming: 'Kommende Schließtage und Sonderöffnungszeiten',
  closedOn: (from, to) => (from === to ? `Geschlossen am ${from}` : `Geschlossen vom ${from} bis ${to}`),
  specialOn: (from, to) => (from === to ? `Sonderöffnungszeiten am ${from}` : `Sonderöffnungszeiten vom ${from} bis ${to}`),
  contact: 'Kontakt',
  address: 'Adresse',
  phone: 'Telefon',
  call: 'Anrufen',
  email: 'E-Mail',
  website: 'Website',
  social: 'Folgen Sie uns',
  language: 'Sprache',
  price: 'Preis',
  legalNotice: 'Impressum',
  legalSpanishOnly: 'Dieses Impressum ist nur auf Spanisch verfügbar.',
  backToRestaurant: 'Zurück zum Restaurant',
  notFoundTitle: 'Dieses Restaurant ist nicht verfügbar',
  notFoundText: (p) => `Vielleicht ist die Adresse falsch geschrieben oder das Restaurant ist nicht mehr bei ${p}.`,
  poweredBy: (product, company) => `Reservierungen und Speisekarte mit ${product} · ${company}`,
  logoAlt: (name) => `Logo von ${name}`,
  coverAlt: (name) => `Foto von ${name}`,
  photoAlt: (name, n) => `Foto ${n} von ${name}`,
  viewMenu: 'Speisekarte ansehen',
  menuTitle: (name) => `Speisekarte von ${name}`,
  menuTabs: 'Speisekarten',
  menuIndex: 'Kategorien',
  menuEmpty: 'Im Moment ist keine Speisekarte verfügbar. Schauen Sie später noch einmal vorbei.',
  dailyMenu: 'Tagesmenü',
  specialMenu: 'Sondermenü',
  menuIncludes: 'Inklusive',
  viewDailyMenu: 'Menü ansehen',
  allergens: {
    gluten: 'Gluten',
    crustaceans: 'Krebstiere',
    eggs: 'Eier',
    fish: 'Fisch',
    peanuts: 'Erdnüsse',
    soy: 'Soja',
    milk: 'Milch',
    nuts: 'Schalenfrüchte',
    celery: 'Sellerie',
    mustard: 'Senf',
    sesame: 'Sesam',
    sulphites: 'Sulfite',
    lupin: 'Lupinen',
    molluscs: 'Weichtiere',
  },
  tags: {
    vegan: 'Vegan',
    vegetarian: 'Vegetarisch',
    gluten_free: 'Glutenfrei',
    spicy: 'Scharf',
    new: 'Neu',
    recommended: 'Empfohlen',
  },
  allergensLabel: 'Allergene',
  marketPrice: 'Tagespreis',
  marketPriceTitle: 'Tagespreis',
  perKg: '/kg',
  per100g: '/100\u00a0g',
  vatIncluded: 'Preise inkl. MwSt.',
  allergenDisclaimer:
    'Diese Angaben dienen nur zur Orientierung. Wenn Sie eine Allergie oder Unverträglichkeit haben, fragen Sie bitte vor der Bestellung beim Personal nach.',
  askStaffAllergens: 'Fragen Sie das Personal nach Allergenen',
  unavailable: 'Ausverkauft',
  filterTitle: 'Nach Allergenen filtern',
  filterIntro: 'Kreuzen Sie an, was Sie nicht essen dürfen, und wir blenden die Gerichte aus, die es enthalten.',
  filterHidden: (n) =>
    n === 0
      ? 'Ihr Filter blendet kein Gericht aus.'
      : n === 1
        ? '1 Gericht durch Ihren Filter ausgeblendet.'
        : `${n} Gerichte durch Ihren Filter ausgeblendet.`,
  filterClear: 'Filter entfernen',
  filterAllHidden: 'Kein Gericht dieser Speisekarte passt zu Ihrem Filter.',
  dishPhotoAlt: (dish) => `Foto von ${dish}`,
  enlargePhoto: (dish) => `Foto von ${dish} vergrößern`,
  closePhoto: 'Schließen',
  demoBanner: 'Demo-Restaurant: Alle Daten sind erfunden.',
};

const it: PublicMessages = {
  directions: 'Indicazioni',
  viewMap: 'Mostra la mappa',
  mapNotice: 'La mappa viene caricata da Google Maps, che può usare cookie.',
  mapTitle: (name) => `Mappa di ${name}`,
  about: 'Chi siamo',
  gallery: 'Foto',
  hours: 'Orari',
  closed: 'Chiuso',
  noHours: 'Chiedi gli orari al ristorante.',
  weekdays: ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'],
  upcoming: 'Prossime chiusure e orari speciali',
  closedOn: (from, to) => (from === to ? `Chiuso il ${from}` : `Chiuso dal ${from} al ${to}`),
  specialOn: (from, to) => (from === to ? `Orario speciale il ${from}` : `Orario speciale dal ${from} al ${to}`),
  contact: 'Contatti',
  address: 'Indirizzo',
  phone: 'Telefono',
  call: 'Chiama',
  email: 'Email',
  website: 'Sito web',
  social: 'Seguici',
  language: 'Lingua',
  price: 'Prezzo',
  legalNotice: 'Note legali',
  legalSpanishOnly: 'Queste note legali sono disponibili solo in spagnolo.',
  backToRestaurant: 'Torna al ristorante',
  notFoundTitle: 'Questo ristorante non è disponibile',
  notFoundText: (p) => `Forse l'indirizzo è scritto male o il ristorante non è più su ${p}.`,
  poweredBy: (product, company) => `Prenotazioni e menu con ${product} · ${company}`,
  logoAlt: (name) => `Logo di ${name}`,
  coverAlt: (name) => `Foto di ${name}`,
  photoAlt: (name, n) => `Foto ${n} di ${name}`,
  viewMenu: 'Vedi il menu',
  menuTitle: (name) => `Menu di ${name}`,
  menuTabs: 'Menu',
  menuIndex: 'Categorie',
  menuEmpty: 'Al momento non c’è nessun menu disponibile. Riprova più tardi.',
  dailyMenu: 'Menu del giorno',
  specialMenu: 'Menu speciale',
  menuIncludes: 'Include',
  viewDailyMenu: 'Vedi il menu del giorno',
  allergens: {
    gluten: 'Glutine',
    crustaceans: 'Crostacei',
    eggs: 'Uova',
    fish: 'Pesce',
    peanuts: 'Arachidi',
    soy: 'Soia',
    milk: 'Latte',
    nuts: 'Frutta a guscio',
    celery: 'Sedano',
    mustard: 'Senape',
    sesame: 'Sesamo',
    sulphites: 'Solfiti',
    lupin: 'Lupini',
    molluscs: 'Molluschi',
  },
  tags: {
    vegan: 'Vegano',
    vegetarian: 'Vegetariano',
    gluten_free: 'Senza glutine',
    spicy: 'Piccante',
    new: 'Novità',
    recommended: 'Consigliato',
  },
  allergensLabel: 'Allergeni',
  marketPrice: 'Prezzo di mercato',
  marketPriceTitle: 'Prezzo di mercato',
  perKg: '/kg',
  per100g: '/100\u00a0g',
  vatIncluded: 'Prezzi IVA inclusa',
  allergenDisclaimer:
    'Queste informazioni sono indicative. Se hai un’allergia o un’intolleranza, chiedi conferma al personale prima di ordinare.',
  askStaffAllergens: 'Chiedi al personale informazioni sugli allergeni',
  unavailable: 'Esaurito',
  filterTitle: 'Filtra per allergeni',
  filterIntro: 'Seleziona ciò che non puoi mangiare e nasconderemo i piatti che lo contengono.',
  filterHidden: (n) =>
    n === 0 ? 'Nessun piatto è nascosto dal tuo filtro.' : n === 1 ? '1 piatto nascosto dal tuo filtro.' : `${n} piatti nascosti dal tuo filtro.`,
  filterClear: 'Togli il filtro',
  filterAllHidden: 'Nessun piatto di questo menu corrisponde al tuo filtro.',
  dishPhotoAlt: (dish) => `Foto di ${dish}`,
  enlargePhoto: (dish) => `Ingrandisci la foto di ${dish}`,
  closePhoto: 'Chiudi',
  demoBanner: 'Ristorante dimostrativo: i dati sono inventati.',
};

export const MESSAGES: Record<Locale, PublicMessages> = { es, en, ca, fr, de, it };

/** Texto fijo de las tarjetas QR impresas (no depende del idioma: siempre castellano e inglés). */
export const QR_CARD_TEXT = 'Escanea para ver la carta · Scan to see the menu';

export function getMessages(locale: Locale): PublicMessages {
  return MESSAGES[locale];
}
