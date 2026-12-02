import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { CustomerTagList, MarketingBadge } from '@/components/customers/CustomerBadges';
import { CustomersNav } from '@/components/customers/CustomersNav';
import { buttonClass } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { SelectField } from '@/components/ui/SelectField';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getRestaurantFacts, searchCustomers } from '@/lib/customers/data';
import { dateInZone, plural } from '@/lib/customers/format';
import {
  customerListHref,
  FILTER_OPTIONS,
  formValues,
  isFiltered,
  MAX_QUERY_LENGTH,
  ORDER_OPTIONS,
  pageCount,
  parseCustomerListParams,
  TAG_OPTIONS,
} from '@/lib/customers/list-params';
import { can } from '@/lib/permissions';
import { formatPhoneDisplay } from '@/lib/reservations/phone';

export const metadata: Metadata = { title: 'Clientes' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId } = await params;
  const sp = await searchParams;
  const ctx = await requirePanelAccess(restaurantId, 'customers.view');
  const p = parseCustomerListParams(sp);
  const [list, facts] = await Promise.all([searchCustomers(restaurantId, p), getRestaurantFacts(restaurantId)]);
  const base = `/panel/${restaurantId}/clientes`;
  const pages = pageCount(list.total);
  const outOfRange = list.total > 0 && p.page > pages;
  const values = formValues(p);
  const canExport = can(ctx.role, 'customers.export') && !ctx.readOnly;

  return (
    <div className="flex flex-col gap-6">
      <CustomersNav restaurantId={restaurantId} current="lista" canSeeLog={can(ctx.role, 'customers.delete')} />
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Clientes</h1>
        <p className="text-muted">Se crean solos con cada reserva. Busca por nombre, teléfono o email.</p>
      </header>
      {sp.aviso === 'error-exportar' && <Notice tone="error">No hemos podido preparar el archivo. Vuelve a intentarlo en un momento.</Notice>}

      {/* key: al cambiar la URL (Quitar filtros, volver atrás), el formulario vuelve a leer sus valores. */}
      <Form key={JSON.stringify(values)} action={base} role="search" aria-label="Buscar clientes" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[14rem] flex-1 flex-col gap-1.5">
          <label htmlFor="f-q" className="text-sm font-bold">
            Buscar
          </label>
          <input id="f-q" name="q" type="search" defaultValue={values.q} maxLength={MAX_QUERY_LENGTH} placeholder="Nombre, teléfono o email" className={inputClass} />
        </div>
        <SelectField label="Etiqueta" name="tag" defaultValue={values.tag} options={TAG_OPTIONS} />
        <SelectField label="Mostrar" name="filtro" defaultValue={values.filtro} options={FILTER_OPTIONS} />
        <SelectField label="Ordenar por" name="orden" defaultValue={values.orden} options={ORDER_OPTIONS} />
        <button type="submit" className={buttonClass('secondary')}>
          Buscar
        </button>
        {isFiltered(p) && (
          <Link href={customerListHref(base, { order: p.order })} className={linkClass}>
            Quitar filtros
          </Link>
        )}
      </Form>

      {canExport && (
        <form method="post" action={`${base}/exportar`} className="flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonClass('secondary')}>
            Exportar a CSV
          </button>
          <p className="text-sm text-muted">Solo salen los clientes que aceptaron recibir comunicaciones comerciales.</p>
        </form>
      )}

      <section aria-labelledby="customers-count" className="flex flex-col gap-3">
        <h2 id="customers-count" className="text-lg font-extrabold">
          {plural(list.total, 'cliente', 'clientes')}
          {pages > 1 && !outOfRange && <span className="font-normal text-muted"> · página {p.page} de {pages}</span>}
        </h2>
        {outOfRange ? (
          <p className="text-muted">
            La página {p.page} no existe: solo hay {pages}.{' '}
            <Link href={customerListHref(base, { ...p, page: pages })} className={linkClass}>
              Ir a la última página
            </Link>
          </p>
        ) : list.customers.length === 0 ? (
          <p className="text-muted">{isFiltered(p) ? 'No hay clientes con esa búsqueda.' : 'Aún no tienes clientes. Aparecerán con la primera reserva.'}</p>
        ) : (
          <div
            role="region"
            aria-label="Lista de clientes"
            tabIndex={0}
            className="overflow-x-auto rounded-[6px] border-2 border-ink/15 bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy"
          >
            <table className="w-full min-w-[56rem] text-left text-sm">
              <caption className="sr-only">Clientes, ordenados por {ORDER_OPTIONS.find((o) => o.value === values.orden)?.label.toLowerCase()}</caption>
              <thead className="border-b-2 border-ink/15 bg-paper">
                <tr>
                  <th scope="col" className="px-3 py-2">Nombre</th>
                  <th scope="col" className="px-3 py-2">Teléfono</th>
                  <th scope="col" className="px-3 py-2">Email</th>
                  <th scope="col" className="px-3 py-2">Etiquetas</th>
                  <th scope="col" className="px-3 py-2 text-right">Visitas</th>
                  <th scope="col" className="px-3 py-2 text-right">No-shows</th>
                  <th scope="col" className="px-3 py-2">Última visita</th>
                  <th scope="col" className="px-3 py-2">Consentimiento comercial</th>
                </tr>
              </thead>
              <tbody>
                {list.customers.map((c) => (
                  <tr key={c.id} className="border-b border-ink/10 last:border-0">
                    <th scope="row" className="px-3 py-2 font-bold">
                      <Link href={`${base}/${c.id}`} className={linkClass}>
                        {c.name}
                      </Link>
                    </th>
                    <td className="px-3 py-2 whitespace-nowrap">{c.phone ? formatPhoneDisplay(c.phone) : '—'}</td>
                    <td className="px-3 py-2 break-all">{c.email ?? '—'}</td>
                    <td className="px-3 py-2">
                      <CustomerTagList tags={c.tags} />
                    </td>
                    <td className="px-3 py-2 text-right">{c.visitsCount}</td>
                    <td className={`px-3 py-2 text-right ${c.noShowCount > 0 ? 'font-bold text-red-800' : ''}`}>{c.noShowCount}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{c.lastVisitMs === null ? '—' : dateInZone(c.lastVisitMs, facts.timeZone)}</td>
                    <td className="px-3 py-2">
                      <MarketingBadge optedIn={c.marketingOptIn} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && !outOfRange && (
          <nav aria-label="Páginas de clientes" className="flex flex-wrap items-center gap-4">
            {p.page > 1 && (
              <Link href={customerListHref(base, { ...p, page: p.page - 1 })} className={linkClass}>
                <span aria-hidden="true">←</span> Anterior
              </Link>
            )}
            {p.page < pages && (
              <Link href={customerListHref(base, { ...p, page: p.page + 1 })} className={linkClass}>
                Siguiente <span aria-hidden="true">→</span>
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
