import { z } from 'zod';
import { SLUG_PATTERN } from '@/lib/slug';

/** Adónde manda el navegador cada visita a una carta. */
export const MENU_VIEW_ENDPOINT = '/api/menu-view';
/** Lo más largo que puede ser el cuerpo: {"slug": 60 caracteres, "menuId": un uuid} y algo de margen. */
export const MENU_VIEW_MAX_BYTES = 512;

const schema = z.strictObject({
  slug: z.string().min(3).max(60).regex(SLUG_PATTERN),
  menuId: z.uuid(),
});
export type MenuViewHit = z.infer<typeof schema>;

/** Cuerpo de la petición: solo el restaurante y la carta (nada del comensal). */
export function menuViewBody(slug: string, menuId: string): string {
  return JSON.stringify({ slug, menuId });
}

/** Cuerpo recibido → visita, o null si no es JSON o no tiene exactamente un slug y un id de carta válidos. */
export function parseMenuView(body: string): MenuViewHit | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * Cuenta una visita a la carta desde el navegador: POST sin cookies (credentials: 'omit'), que sigue aunque se cierre la
 * página (keepalive). Nunca lanza: si falla, esa visita no se cuenta y la carta sigue igual.
 */
export async function sendMenuView(slug: string, menuId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    await fetchImpl(MENU_VIEW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: menuViewBody(slug, menuId),
      credentials: 'omit',
      keepalive: true,
      cache: 'no-store',
    });
  } catch {
    // Sin red o bloqueado por el navegador: no pasa nada.
  }
}
