import { clientIpFrom, withinMenuViewLimit } from '@/lib/booking/rate-limit';
import { MENU_VIEW_MAX_BYTES, parseMenuView } from '@/lib/public/menu-view-counter';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Cuerpo como texto, o null si pasa de `max` bytes. Con un Content-Length numérico mayor que el tope, ni se lee; si no,
 * se lee a trozos y se corta (cancelando la lectura) en cuanto se pasa, sin esperar al resto.
 */
async function readBodyCapped(request: Request, max: number): Promise<string | null> {
  const declared = request.headers.get('content-length');
  if (declared !== null && /^\d+$/.test(declared.trim()) && Number(declared) > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Visita a una carta (la manda la página /[slug]/menu desde el navegador): {"slug", "menuId"} y nada más. Con el
 * límite de 30 por carta y huella de la IP cada hora (y 300 por huella sea cual sea la carta), la suma con
 * record_menu_view (clave de servicio). Ignora lo que el navegador marque como de otra web (Sec-Fetch-Site distinto de
 * same-origin; sin la cabecera, cuenta). Responde siempre 204, sin decir si contó: ni cookies, ni datos del comensal, ni
 * la IP o su huella en los logs.
 */
export async function POST(request: Request) {
  try {
    const site = request.headers.get('sec-fetch-site');
    const body = site === null || site === 'same-origin' ? await readBodyCapped(request, MENU_VIEW_MAX_BYTES) : null;
    const view = body === null ? null : parseMenuView(body);
    if (view) {
      const admin = createAdminClient();
      if (await withinMenuViewLimit(admin, view.slug, view.menuId, clientIpFrom(request.headers))) {
        const { error } = await admin.rpc('record_menu_view', { p_slug: view.slug, p_menu_id: view.menuId });
        if (error) console.error('[carta.visitas] no se pudo contar', error.code ?? 'unknown');
      }
    }
  } catch (e) {
    console.error('[carta.visitas] no se pudo contar', e instanceof Error ? e.message : '(sin mensaje)');
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
