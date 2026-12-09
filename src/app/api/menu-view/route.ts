import { clientIpFrom, withinMenuViewLimit } from '@/lib/booking/rate-limit';
import { MENU_VIEW_MAX_BYTES, parseMenuView } from '@/lib/public/menu-view-counter';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Visita a una carta (la manda la página /[slug]/menu desde el navegador): {"slug", "menuId"} y nada más. Con el
 * límite de 30 por carta y huella de la IP cada hora, la suma con record_menu_view (clave de servicio). Responde
 * siempre 204, sin decir si contó: ni cookies, ni datos del comensal, ni la IP o su huella en los logs.
 */
export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get('content-length') ?? '0');
    const body = length > MENU_VIEW_MAX_BYTES ? '' : await request.text();
    const view = body.length <= MENU_VIEW_MAX_BYTES ? parseMenuView(body) : null;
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
