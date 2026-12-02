import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';
import { requirePanelAccess } from '@/lib/auth/guards';
import { csvFileName, customersCsv } from '@/lib/customers/csv';
import { getMarketingCustomers, getRestaurantFacts } from '@/lib/customers/data';
import { isoDateInZone } from '@/lib/customers/format';
import { dbError } from '@/lib/db-errors';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «Exportar a CSV» (solo el Administrador, con un formulario POST: un enlace de otra web no la dispara). Solo los
 * clientes con consentimiento comercial y sin anonimizar. Se anota en el registro antes de entregar el archivo; si no
 * se puede anotar (o falla la lectura), no hay archivo: vuelve a la lista con un aviso.
 */
export async function POST(request: Request, { params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'customers.export');
  // FByte en soporte (y un restaurante desactivado) no exporta.
  if (ctx.readOnly || ctx.restaurant.status === 'disabled') notFound();
  const back = NextResponse.redirect(new URL(`/panel/${restaurantId}/clientes?aviso=error-exportar`, request.url), 303);

  let body: string;
  let fileName: string;
  try {
    const [rows, facts] = await Promise.all([getMarketingCustomers(restaurantId), getRestaurantFacts(restaurantId)]);
    body = customersCsv(rows, facts.timeZone);
    fileName = csvFileName(ctx.restaurant.slug, isoDateInZone(Date.now(), facts.timeZone));
    const supabase = await createClient();
    const { error } = await supabase.rpc('log_customer_export', { p_restaurant_id: restaurantId, p_rows: rows.length });
    if (error) {
      dbError('clientes.exportar', error);
      return back;
    }
  } catch (e) {
    console.error('[clientes.exportar]', e instanceof Error ? e.message : '(sin mensaje)');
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
