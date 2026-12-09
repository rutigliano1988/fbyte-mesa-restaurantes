import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isIP } from 'node:net';
import { ipFingerprint, secretFingerprint } from './token';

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

/** Cambios de una misma reserva desde su enlace: 5 al día (cancelar no cuenta). */
export const CHANGE_LIMIT = { max: 5, windowSeconds: 86_400 } as const;

/** Visitas a la carta (Hito 5B): 30 por carta y huella de la IP cada hora. */
export const MENU_VIEW_LIMIT = { max: 30, windowSeconds: 3_600 } as const;
/** Y, además, 300 por huella de la IP cada hora sea cual sea la carta (cambiar el id en cada petición no lo evita). */
export const MENU_VIEW_IP_LIMIT = { max: 300, windowSeconds: 3_600 } as const;

export type RateLimitAction = keyof typeof RATE_LIMITS;

/** Claves `<acción>:<restaurante>:<huella de la IP>` con su límite. */
export function rateLimitKeys(action: RateLimitAction, slug: string, fingerprint: string) {
  return RATE_LIMITS[action].map((l) => ({ key: `${l.name}:${slug}:${fingerprint}`, max: l.max, windowSeconds: l.windowSeconds }));
}

// Fiable solo detrás de Vercel, que reescribe x-forwarded-for; con otro proxy delante, revisar.
/** IP del comensal según el proxy (Vercel pone x-forwarded-for); 'unknown' si no llega. */
export function clientIpFrom(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * Sujeto del límite: la IPv4 tal cual; la IPv6 agrupada por su prefijo /64 (para que no se pueda rotar dentro de una);
 * la IPv4 mapeada (::ffff:1.2.3.4) cuenta como IPv4. Lo que no es una IP (p. ej. 'unknown') se queda igual.
 */
export function rateLimitSubject(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  let host: string;
  try {
    host = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(1, -1);
  } catch {
    return ip;
  }
  const [head, tail] = host.split('::');
  const first = head ? head.split(':') : [];
  const last = tail ? tail.split(':') : [];
  const groups = tail === undefined ? first : [...first, ...Array<string>(8 - first.length - last.length).fill('0'), ...last];
  if (groups.length !== 8) return ip;
  if (groups.slice(0, 5).every((g) => parseInt(g, 16) === 0) && parseInt(groups[5], 16) === 0xffff) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return `${groups.slice(0, 4).map((g) => g.padStart(4, '0')).join(':')}::/64`;
}

/**
 * Suma un intento a cada límite de la acción y dice si sigue dentro. Si la BD falla, deja pasar (lo registra): la
 * operación de después fallará igual y no queremos un «demasiados intentos» falso.
 */
export async function withinRateLimit(admin: SupabaseClient, action: RateLimitAction, slug: string, ip: string): Promise<boolean> {
  return hitAll(admin, action, rateLimitKeys(action, slug, ipFingerprint(rateLimitSubject(ip))));
}

/**
 * Suma una modificación a la reserva del enlace (`change:<restaurante>:<huella secreta de la huella del token>`) y dice
 * si sigue dentro de las 5 al día. Mismo criterio que `withinRateLimit` si la BD falla.
 */
export async function withinChangeLimit(admin: SupabaseClient, slug: string, hash: string): Promise<boolean> {
  return hitAll(admin, 'change', [{ key: `change:${slug}:${secretFingerprint(hash)}`, ...CHANGE_LIMIT }]);
}

/**
 * Suma una visita y dice si sigue dentro de los dos límites. Primero `menuviewip:<huella de la IP>` (300 por hora);
 * si ya se ha pasado, corta sin tocar la clave por carta (su restaurante y su id los elige quien llama: cada uno
 * nuevo insertaría una fila en `rate_limits`). Después `menuview:<restaurante>:<carta>:<huella de la IP>` (30 por
 * hora). Mismo criterio que `withinRateLimit` si la BD falla. La IP nunca llega a la BD.
 */
export async function withinMenuViewLimit(admin: SupabaseClient, slug: string, menuId: string, ip: string): Promise<boolean> {
  const fingerprint = ipFingerprint(rateLimitSubject(ip));
  if (!(await hitAll(admin, 'menuview', [{ key: `menuviewip:${fingerprint}`, ...MENU_VIEW_IP_LIMIT }]))) return false;
  return hitAll(admin, 'menuview', [{ key: `menuview:${slug}:${menuId}:${fingerprint}`, ...MENU_VIEW_LIMIT }]);
}

async function hitAll(admin: SupabaseClient, action: string, limits: { key: string; max: number; windowSeconds: number }[]): Promise<boolean> {
  let ok = true;
  for (const l of limits) {
    const { data, error } = await admin.rpc('hit_rate_limit', { p_key: l.key, p_max_hits: l.max, p_window_seconds: l.windowSeconds });
    if (error) {
      console.error('[rate-limit] no se pudo comprobar', action, error.code ?? 'unknown');
      continue;
    }
    if (data !== true) ok = false;
  }
  return ok;
}
