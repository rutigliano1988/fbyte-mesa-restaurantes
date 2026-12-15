/** Capturas de la portada (en public/landing/). Las rellena `pnpm screenshots` (Tarea 12); vacío = sin sección. */
export type LandingShot = { src: string; alt: string; width: number; height: number; device: 'desktop' | 'mobile' };

export const LANDING_SHOTS: readonly LandingShot[] = [];

/** Imagen para redes (1200×630). null = sin imagen. */
export const LANDING_OG: { src: string; width: number; height: number } | null = null;
