import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getRestaurantFacts } from '@/lib/customers/data';
import { todayInTimeZone } from '@/lib/schedule';
import { statsCsv, statsCsvFileName } from '@/lib/stats/csv';
import { getRestaurantStats } from '@/lib/stats/data';
import { parsePeriod, periodHref } from '@/lib/stats/period';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Un campo del formulario como texto (o nada si no llega o es un archivo). */
function field(fd: FormData | null, name: string): string | undefined {
  const value = fd?.get(name);
  return typeof value === 'string' ? value : undefined;
}

/**
 * «Exportar a CSV» de las estadísticas (Administrador y Encargado, con un formulario POST: un enlace de otra web no la
 * dispara). Una fila por día del periodo del formulario (desde/hasta; si no valen, los últimos 30 días). Solo agregados,
 * así que no se anota en el registro de clientes. Si falla la lectura, no hay archivo: vuelve con un aviso.
 */
export async function POST(request: Request, { params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'stats.view');
  // FByte en soporte (y un restaurante desactivado) no exporta.
  if (ctx.readOnly || ctx.restaurant.status === 'disabled') notFound();
  const base = `/panel/${restaurantId}/estadisticas`;

  let body: string;
  let fileName: string;
  let back = NextResponse.redirect(new URL(`${base}?aviso=error-exportar`, request.url), 303);
  try {
    const fd = await request.formData().catch(() => null);
    const facts = await getRestaurantFacts(restaurantId);
    const period = parsePeriod({ desde: field(fd, 'desde'), hasta: field(fd, 'hasta') }, todayInTimeZone(facts.timeZone));
    const href = periodHref(base, period);
    back = NextResponse.redirect(new URL(`${href}${href.includes('?') ? '&' : '?'}aviso=error-exportar`, request.url), 303);
    const stats = await getRestaurantStats(restaurantId, period);
    body = statsCsv(stats.byDay);
    fileName = statsCsvFileName(ctx.restaurant.slug, stats.from, stats.to);
  } catch (e) {
    console.error('[estadisticas.exportar]', e instanceof Error ? e.message : '(sin mensaje)');
    return back;
  }
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
