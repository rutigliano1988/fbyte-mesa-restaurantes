/** Único sitio donde vive el nombre del producto (provisional). */
export const BRAND = {
  productName: 'Mesa',
  company: 'FByte Solutions',
  companyUrl: 'https://fbytesolutions.com',
  tagline: 'Reservas, menú digital y tu local en un mismo panel.',
  poweredBy: 'Reservas y menú con Mesa · FByte Solutions',
  /**
   * Contacto comercial de la portada (no son secretos). Vacío = su botón no sale; los dos vacíos = sin sección de
   * contacto. WhatsApp: el móvil, con o sin +34 (p. ej. '600 000 000').
   */
  contact: {
    whatsapp: '+34 621 328 110',
    email: 'info@fbytesolutions.com',
  },
  /**
   * Datos legales de FByte (LSSI) para el aviso legal, la privacidad y las cookies del panel (/legal/…), y titular de las
   * páginas legales de la demo. FByte es una LLC de EE. UU.: su identificador fiscal es el EIN, no un NIF.
   */
  legal: {
    name: 'FByte Solutions LLC',
    taxIdLabel: 'EIN',
    taxId: '35-2988815',
    address: '1209 Mountain Road Pl NE, Ste N, Albuquerque, NM 87110, USA',
    phone: '+34 621 328 110',
    email: 'info@fbytesolutions.com',
  },
} as const;
