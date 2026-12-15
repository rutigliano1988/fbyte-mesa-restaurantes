import { BRAND } from '@/config/brand';
import type { LegalSection } from './privacy';

/** Las páginas legales de FByte (para el equipo de los restaurantes y el personal de FByte), solo en castellano. */
export const FBYTE_LEGAL_PAGES = [
  { href: '/legal/aviso-legal', label: 'Aviso legal' },
  { href: '/legal/privacidad', label: 'Privacidad' },
  { href: '/legal/cookies', label: 'Cookies' },
] as const;

const lines = (...paragraphs: string[]) => paragraphs.join('\n');
const L = BRAND.legal;
const owner = `${L.name}, con ${L.taxIdLabel} ${L.taxId}, domicilio en ${L.address}, teléfono ${L.phone} y email ${L.email}`;

/** Aviso legal (LSSI-CE) del servicio. Plantilla PENDIENTE DE REVISIÓN LEGAL. */
export function fbyteLegalNoticeSections(): LegalSection[] {
  return [
    {
      heading: 'Titular',
      body: `En cumplimiento de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI-CE), te informamos de que ${BRAND.productName} es un servicio de ${BRAND.company}: ${owner}.`,
    },
    {
      heading: 'Para qué es',
      body: `${BRAND.productName} es la plataforma con la que los restaurantes gestionan sus reservas, su carta y su web. El panel es solo para los equipos de los restaurantes y para el personal de ${BRAND.company}.`,
    },
    {
      heading: 'Webs de los restaurantes',
      body: `Cada restaurante es responsable de su web, su carta y su política de privacidad, que encontrarás en su propia web. ${BRAND.company} solo presta el servicio técnico.`,
    },
    {
      heading: 'Contenidos y uso',
      body: `Los textos, el diseño y el código de ${BRAND.productName} son de ${BRAND.company}. No se pueden copiar sin permiso. Tienes que usar el panel de buena fe y no intentar acceder a datos de otros restaurantes.`,
    },
    { heading: 'Ley aplicable', body: 'Se aplica la legislación española.' },
  ];
}

/** Privacidad de las cuentas del equipo (y del personal de FByte). Plantilla PENDIENTE DE REVISIÓN LEGAL. */
export function fbytePrivacySections(): LegalSection[] {
  return [
    {
      heading: 'Qué cubre',
      body: `Esta política cubre las cuentas del panel de ${BRAND.productName}: las de los equipos de los restaurantes y las del personal de ${BRAND.company}. Los datos de los comensales los trata cada restaurante, con su propia política de privacidad.`,
    },
    { heading: 'Responsable', body: `${owner}.` },
    {
      heading: 'Qué datos tratamos',
      body: lines(
        'Tu nombre y tu email, para tu cuenta, tus invitaciones y la recuperación de tu contraseña.',
        'Tu sesión, para que no tengas que entrar cada vez.',
        'Registros técnicos de acceso y de errores (fecha, hora, IP y navegador) que guardan nuestros proveedores, y el registro de lo que haces con los datos de los clientes (exportar, descargar, borrar o quitar un consentimiento).',
      ),
    },
    {
      heading: 'Para qué y con qué base legal',
      body: `Para darte acceso al panel y prestar el servicio al restaurante del que formas parte: la ejecución del contrato con el restaurante y nuestro interés legítimo en que el servicio funcione y sea seguro (art. 6.1.b y 6.1.f RGPD).`,
    },
    {
      heading: 'Cuánto tiempo',
      body: 'Mientras tengas cuenta en algún restaurante. Los registros técnicos, lo que fijan nuestros proveedores (normalmente, unos días); el registro de acciones sobre datos de clientes, 3 años.',
    },
    {
      heading: 'Destinatarios y transferencias',
      body: lines(
        'No vendemos ni cedemos tus datos. Los tratan por nuestra cuenta estos subencargados: Supabase (base de datos e inicio de sesión, UE), Vercel (alojamiento) y Resend (envío de emails).',
        'Vercel y Resend son empresas de EE. UU.: los datos que tratan pueden transferirse a ese país, con la garantía del Marco de Privacidad de Datos UE-EE. UU. o de cláusulas contractuales tipo.',
      ),
    },
    {
      heading: 'Tus derechos',
      body: lines(
        `Puedes pedir acceso, rectificación, supresión, limitación del tratamiento y portabilidad, u oponerte, escribiendo a ${L.email}.`,
        'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      ),
    },
  ];
}

/** Cookies del panel y del inicio de sesión: solo las técnicas de la sesión. Plantilla PENDIENTE DE REVISIÓN LEGAL. */
export function fbyteCookieSections(): LegalSection[] {
  return [
    {
      heading: 'Qué cookies usamos',
      body: 'Solo cookies técnicas, necesarias para que funcione el inicio de sesión: las de la sesión de Supabase (su nombre empieza por «sb-»), que guardan que has entrado. Sin ellas no puedes usar el panel, así que no te pedimos permiso para usarlas.',
    },
    { heading: 'Lo que no usamos', body: 'Ni cookies de análisis, ni de publicidad, ni de terceros.' },
    { heading: 'Cuánto duran', body: 'Se renuevan mientras usas el panel y se borran cuando pulsas «Salir».' },
    { heading: 'Cómo controlarlas', body: 'Puedes borrarlas desde la configuración de tu navegador; después tendrás que volver a entrar.' },
  ];
}
