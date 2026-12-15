import { BRAND } from '@/config/brand';

/** Capturas de la portada (en public/landing/). Las rellena `pnpm screenshots` (Tarea 12); vacío = sin sección. */
export type LandingShot = { src: string; alt: string; width: number; height: number; device: 'desktop' | 'mobile' };

export const LANDING_SHOTS: readonly LandingShot[] = [
  {
    src: '/landing/panel-reservas.webp',
    alt: `Panel de ${BRAND.productName}: las reservas del día de Casa Candela, con la hora, las personas y la mesa de cada una.`,
    width: 1280,
    height: 800,
    device: 'desktop',
  },
  {
    src: '/landing/panel-estadisticas.webp',
    alt: `Panel de ${BRAND.productName}: estadísticas de reservas, comensales, ocupación, cancelaciones y no-shows de los últimos 30 días.`,
    width: 1280,
    height: 800,
    device: 'desktop',
  },
  {
    src: '/landing/carta-movil.webp',
    alt: 'Carta digital de un restaurante en el móvil, con los platos por categorías, sus fotos, precios y alérgenos.',
    width: 824,
    height: 1677,
    device: 'mobile',
  },
  {
    src: '/landing/miniweb-movil.webp',
    alt: 'Mini-web de un restaurante en el móvil, con la foto del local, los botones de reservar, ver la carta, cómo llegar y llamar, y quiénes son.',
    width: 824,
    height: 1677,
    device: 'mobile',
  },
];

/** Imagen para redes (1200×630). null = sin imagen. */
export const LANDING_OG: { src: string; width: number; height: number } | null = { src: '/landing/og.jpg', width: 1200, height: 630 };
