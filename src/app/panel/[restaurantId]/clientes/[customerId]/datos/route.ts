import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getCustomerDataExport } from '@/lib/customers/data';
import { customerDataDocument } from '@/lib/customers/data-document';
import { buildCustomerDataPdf } from '@/lib/customers/data-pdf';
import { isoDateInZone } from '@/lib/customers/format';
import { dbError } from '@/lib/db-errors';
import { createClient } from '@/lib/supabase/server';
import { uuidSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «Descargar sus datos» (derecho de acceso; solo el Administrador, con un formulario POST): PDF A4 con la ficha, los
 * consentimientos, las notas internas y todas sus reservas. Se anota en el registro antes de entregarlo; si no se puede,
 * no hay archivo y vuelve a la ficha con un aviso. Una ficha anonimizada no se descarga (404). El nombre del archivo no
 * lleva datos del cliente.
 */
export async function POST(request: Request, { params }: { params: Promise<{ restaurantId: string; customerId: string }> }) {
  const { restaurantId, customerId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'customers.export');
  if (ctx.readOnly || ctx.restaurant.status === 'disabled' || !uuidSchema.safeParse(customerId).success) notFound();
  const back = NextResponse.redirect(new URL(`/panel/${restaurantId}/clientes/${customerId}?aviso=error-descarga`, request.url), 303);

  let input: Awaited<ReturnType<typeof getCustomerDataExport>>;
  try {
    input = await getCustomerDataExport(restaurantId, customerId, Date.now());
  } catch (e) {
    console.error('[clientes.descargar]', e instanceof Error ? e.message : '(sin mensaje)');
    return back;
  }
  if (!input) notFound();

  let pdf: Uint8Array;
  try {
    pdf = await buildCustomerDataPdf(customerDataDocument(input));
    const supabase = await createClient();
    const { error } = await supabase.rpc('log_customer_download', { p_customer_id: customerId });
    if (error) {
      dbError('clientes.descargar', error);
      return back;
    }
  } catch (e) {
    console.error('[clientes.descargar]', e instanceof Error ? e.message : '(sin mensaje)');
    return back;
  }
  const fileName = `datos-cliente-${customerId.slice(0, 8)}-${isoDateInZone(input.generatedMs, input.restaurant.timeZone)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
