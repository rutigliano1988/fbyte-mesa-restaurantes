import { BRAND } from '@/config/brand';

/** Todos los textos de la portada (página de venta). Sin precios, sin cifras inventadas, sin promesas que el producto no cumpla. */
export const LANDING = {
  title: `${BRAND.productName} · Reservas, carta digital y la web de tu restaurante`,
  description:
    'Reservas online y por teléfono, carta digital con QR y alérgenos y la web de tu restaurante, en un solo panel. De FByte Solutions.',
  hero: {
    title: 'Tu restaurante, en un solo panel.',
    text: 'Reservas online y por teléfono, carta digital con QR y una web para tu local. Todo junto, en un panel pensado para el día a día de un restaurante.',
    demo: 'Ver la demo',
    contact: 'Escríbenos',
    login: 'Entrar al panel',
  },
  features: {
    title: `Lo que hace ${BRAND.productName}`,
    items: [
      { title: 'Tu mini-web', text: 'Una página para tu restaurante con fotos, horario, mapa y contacto. En varios idiomas y preparada para Google.' },
      { title: 'Carta digital con QR', text: 'Tus platos con precios, fotos y los 14 alérgenos, en varios idiomas. La cambias desde el móvil y el QR de las mesas sigue valiendo.' },
      { title: 'Reservas online y por teléfono', text: 'Tus clientes reservan desde tu web y tú apuntas las llamadas en el mismo panel. Una sola agenda, con las mesas asignadas.' },
      { title: 'Tus clientes, ordenados', text: 'Cada cliente con su historial de visitas y sus notas. Sabes quién es de la casa y quién suele fallar.' },
      { title: 'Estadísticas claras', text: 'Cuántas reservas entran, de dónde vienen y cuánta gente mira tu carta.' },
      { title: 'RGPD resuelto', text: 'La información de privacidad y el permiso para enviar novedades, ya preparados para tus clientes.' },
    ],
  },
  shots: { title: 'Así se ve' },
  steps: {
    title: 'Cómo empezar',
    items: [
      { title: 'Hablamos', text: `Nos cuentas cómo funciona tu restaurante y te enseñamos ${BRAND.productName} con la demo.` },
      { title: 'Lo dejamos listo', text: 'Cargamos contigo tu carta, tu horario y tus mesas.' },
      { title: 'Empiezas a recibir reservas', text: 'Pones el QR en las mesas y el enlace en Google y en tus redes. Y a funcionar.' },
    ],
  },
  contact: {
    title: '¿Hablamos?',
    text: 'Cuéntanos qué necesita tu restaurante y te respondemos lo antes posible.',
    whatsappLabel: 'Escríbenos por WhatsApp',
    emailLabel: 'Escríbenos un email',
    whatsappMessage: `Hola, me interesa ${BRAND.productName} para mi restaurante.`,
    emailSubject: `Quiero saber más de ${BRAND.productName}`,
  },
  footer: { legal: 'Aviso legal', privacy: 'Privacidad', cookies: 'Cookies' },
} as const;
