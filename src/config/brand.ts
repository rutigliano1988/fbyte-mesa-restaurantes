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
    whatsapp: '',
    email: '',
  },
  /**
   * Datos legales de FByte (LSSI) para el aviso legal, la privacidad y las cookies del panel (/legal/…).
   * PENDIENTE: el usuario tiene que darlos antes de vender (docs/setup.md, «Revisión legal»).
   */
  legal: {
    name: 'PENDIENTE',
    taxId: 'PENDIENTE',
    address: 'PENDIENTE',
    email: 'PENDIENTE',
  },
} as const;
