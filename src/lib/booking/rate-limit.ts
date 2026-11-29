import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ipFingerprint } from './token';

/** Límites de la decisión 13 (y uno generoso para consultar horas libres). */
export const RATE_LIMITS = {
  /** Alta online: 5 cada 10 min y 20 al día. */
  book: [
    { name: 'book10m', max: 5, windowSeconds: 600 },
    { name: 'bookday', max: 20, windowSeconds: 86_400 },
  ],
  /** Ver, modificar y cancelar con el token: 30 cada 10 min. */
  token: [{ name: 'token', max: 30, windowSeconds: 600 }],
  /** Pedir las horas libres de un día: 120 cada 10 min. */
  slots: [{ name: 'slots', max: 120, windowSeconds: 600 }],
} as const;

export type RateLimitAction = keyof typeof RATE_LIMITS;

/** Claves `<acción>:<restaurante>:<huella de la IP>` con su límite. */
export function rateLimitKeys(action: RateLimitAction, slug: string, fingerprint: string) {
  return RATE_LIMITS[action].map((l) => ({ key: `${l.name}:${slug}:${fingerprint}`, max: l.max, windowSeconds: l.windowSeconds }));
}

/** IP del comensal según el proxy (Vercel pone x-forwarded-for); 'unknown' si no llega. */
export function clientIpFrom(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * Suma un intento a cada límite de la acción y dice si sigue dentro. Si la BD falla, deja pasar (lo registra): la
 * operación de después fallará igual y no queremos un «demasiados intentos» falso.
 */
export async function withinRateLimit(admin: SupabaseClient, action: RateLimitAction, slug: string, ip: string): Promise<boolean> {
  let ok = true;
  for (const l of rateLimitKeys(action, slug, ipFingerprint(ip))) {
    const { data, error } = await admin.rpc('hit_rate_limit', { p_key: l.key, p_max_hits: l.max, p_window_seconds: l.windowSeconds });
    if (error) {
      console.error('[rate-limit] no se pudo comprobar', action, error.message);
      continue;
    }
    if (data !== true) ok = false;
  }
  return ok;
}
