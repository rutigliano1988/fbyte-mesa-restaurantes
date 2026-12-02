import type { Metadata } from 'next';
import Link from 'next/link';
import { CustomersNav } from '@/components/customers/CustomersNav';
import { requirePanelAccess } from '@/lib/auth/guards';
import { AUDIT_ACTION_LABELS_ES, auditActor, exportedCountText } from '@/lib/customers/audit';
import { AUDIT_PER_PAGE, getAuditPage, getRestaurantFacts } from '@/lib/customers/data';
import { dateTimeInZone } from '@/lib/customers/format';

export const metadata: Metadata = { title: 'Registro de clientes' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/** ?pagina= de la URL (1 si no se entiende). */
function pageParam(value: string | string[] | undefined): number {
  return typeof value === 'string' && /^\d{1,5}$/.test(value) && Number(value) >= 1 ? Number(value) : 1;
}

/** Registro de acciones sobre datos de clientes (solo el Administrador; FByte en soporte también lo ve). */
export default async function CustomerAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId } = await params;
  const sp = await searchParams;
  await requirePanelAccess(restaurantId, 'customers.delete');
  const page = pageParam(sp.pagina);
  const [log, facts] = await Promise.all([getAuditPage(restaurantId, page), getRestaurantFacts(restaurantId)]);
  const base = `/panel/${restaurantId}/clientes`;
  const pages = Math.max(1, Math.ceil(log.total / AUDIT_PER_PAGE));
  const outOfRange = log.total > 0 && page > pages;
  const pageHref = (n: number) => (n > 1 ? `${base}/registro?pagina=${n}` : `${base}/registro`);

  return (
    <div className="flex flex-col gap-6">
      <CustomersNav restaurantId={restaurantId} current="registro" canSeeLog />
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Registro</h1>
        <p className="text-muted">
          Quién ha exportado, descargado o borrado datos de clientes, o quitado un consentimiento. Se guarda 3 años.
        </p>
      </header>
      {outOfRange ? (
        <p className="text-muted">
          La página {page} no existe: solo hay {pages}.{' '}
          <Link href={pageHref(pages)} className={linkClass}>
            Ir a la última página
          </Link>
        </p>
      ) : log.entries.length === 0 ? (
        <p className="text-muted">{log.total > 0 ? 'No hay más entradas en esta página.' : 'Todavía no hay nada en el registro.'}</p>
      ) : (
        <div
          role="region"
          aria-label="Registro de clientes"
          tabIndex={0}
          className="overflow-x-auto rounded-[6px] border-2 border-ink/15 bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy"
        >
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Registro, de lo más reciente a lo más antiguo</caption>
            <thead className="border-b-2 border-ink/15 bg-paper">
              <tr>
                <th scope="col" className="px-3 py-2">Fecha y hora</th>
                <th scope="col" className="px-3 py-2">Quién</th>
                <th scope="col" className="px-3 py-2">Qué</th>
                <th scope="col" className="px-3 py-2">Cliente</th>
              </tr>
            </thead>
            <tbody>
              {log.entries.map((e) => (
                <tr key={e.id} className="border-b border-ink/10 last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap">{dateTimeInZone(e.createdMs, facts.timeZone)}</td>
                  <td className="px-3 py-2">{auditActor(e.action, e.actorId, log.team)}</td>
                  <td className="px-3 py-2">{AUDIT_ACTION_LABELS_ES[e.action]}</td>
                  <td className="px-3 py-2">
                    {e.customerId === null ? (
                      exportedCountText(e.rows)
                    ) : e.customerAnonymized || e.customerName === null ? (
                      'Cliente anonimizado'
                    ) : (
                      <Link href={`${base}/${e.customerId}`} className={linkClass}>
                        {e.customerName}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && !outOfRange && (
        <nav aria-label="Páginas del registro" className="flex flex-wrap items-center gap-4">
          <span className="text-sm text-muted">
            Página {page} de {pages}
          </span>
          {page > 1 && (
            <Link href={pageHref(page - 1)} className={linkClass}>
              <span aria-hidden="true">←</span> Más recientes
            </Link>
          )}
          {page < pages && (
            <Link href={pageHref(page + 1)} className={linkClass}>
              Más antiguas <span aria-hidden="true">→</span>
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
