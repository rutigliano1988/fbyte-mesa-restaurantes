import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CustomerTagList } from '@/components/customers/CustomerBadges';
import { CustomerForm } from '@/components/customers/CustomerForm';
import { CustomersNav } from '@/components/customers/CustomersNav';
import { EraseCustomer } from '@/components/customers/EraseCustomer';
import { MarketingConsent } from '@/components/customers/MarketingConsent';
import { ReservationStatusBadge } from '@/components/reservations/ReservationStatusBadge';
import { buttonClass } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { SectionCard } from '@/components/ui/SectionCard';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getActiveReservations, getCustomer, getCustomerReservations, getRestaurantFacts, HISTORY_LIMIT } from '@/lib/customers/data';
import { dateInZone, dateTimeInZone, plural } from '@/lib/customers/format';
import { upcomingBlockers } from '@/lib/customers/rows';
import { can } from '@/lib/permissions';
import { SOURCE_LABELS_ES, STATUS_LABELS_ES } from '@/lib/reservations/codes';
import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { uuidSchema } from '@/lib/validation/schemas';

export const metadata: Metadata = { title: 'Cliente' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string; customerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId, customerId } = await params;
  const sp = await searchParams;
  const ctx = await requirePanelAccess(restaurantId, 'customers.view');
  if (!uuidSchema.safeParse(customerId).success) notFound();
  const customer = await getCustomer(restaurantId, customerId);
  if (!customer) notFound();
  const [history, active, facts] = await Promise.all([
    getCustomerReservations(restaurantId, customerId),
    getActiveReservations(restaurantId, customerId),
    getRestaurantFacts(restaurantId),
  ]);
  const tz = facts.timeZone;
  const base = `/panel/${restaurantId}/clientes`;
  const anonymized = customer.anonymizedMs !== null;
  // FByte en soporte ve, pero no edita, exporta, descarga ni borra; una ficha anonimizada, en solo lectura.
  const editable = !ctx.readOnly && !anonymized;
  const isAdmin = can(ctx.role, 'customers.delete');
  const blockers = upcomingBlockers(active).map((r) => ({
    id: r.id,
    href: `/panel/${restaurantId}/reservas/${r.id}`,
    text: `${dateTimeInZone(r.startMs, tz)} · ${plural(r.partySize, 'persona', 'personas')} · ${STATUS_LABELS_ES[r.status]}`,
  }));

  return (
    <div className="flex flex-col gap-6">
      <CustomersNav restaurantId={restaurantId} current={null} canSeeLog={isAdmin} />
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">{customer.name}</h1>
        <p className="text-muted">
          Cliente desde el {dateInZone(customer.createdMs, tz)}
          {anonymized && ` · Datos borrados el ${dateInZone(customer.anonymizedMs as number, tz)}: la ficha queda en solo lectura`}
        </p>
        <Link href={base} className={linkClass}>
          Volver a la lista
        </Link>
      </header>
      {sp.aviso === 'error-descarga' && <Notice tone="error">No hemos podido preparar el PDF. Vuelve a intentarlo en un momento.</Notice>}

      <SectionCard title="Datos de contacto">
        {editable ? (
          <CustomerForm
            restaurantId={restaurantId}
            customerId={customer.id}
            initial={{
              name: customer.name,
              phone: customer.phone ? formatPhoneDisplay(customer.phone) : '',
              email: customer.email ?? '',
              notes: customer.notes ?? '',
              tags: customer.tags,
            }}
          />
        ) : (
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
            <dt className="font-bold">Teléfono</dt>
            <dd>{customer.phone ? formatPhoneDisplay(customer.phone) : '—'}</dd>
            <dt className="font-bold">Email</dt>
            <dd className="break-all">{customer.email ?? '—'}</dd>
            <dt className="font-bold">Etiquetas</dt>
            <dd>
              <CustomerTagList tags={customer.tags} />
            </dd>
            <dt className="font-bold">Notas internas</dt>
            <dd>
              <span className="whitespace-pre-line">{customer.notes ?? '—'}</span>
              <p className="text-sm text-muted">El cliente puede pedir ver estas notas.</p>
            </dd>
          </dl>
        )}
      </SectionCard>

      <SectionCard title="Resumen">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="font-bold">Visitas</dt>
          <dd>{customer.visitsCount}</dd>
          <dt className="font-bold">No-shows</dt>
          <dd className={customer.noShowCount > 0 ? 'font-bold text-red-800' : ''}>{customer.noShowCount}</dd>
          <dt className="font-bold">Cancelaciones</dt>
          <dd>{customer.cancelCount}</dd>
          <dt className="font-bold">Última visita</dt>
          <dd>{customer.lastVisitMs === null ? '—' : dateInZone(customer.lastVisitMs, tz)}</dd>
        </dl>
      </SectionCard>

      <SectionCard title="Consentimiento comercial">
        <MarketingConsent
          restaurantId={restaurantId}
          customerId={customer.id}
          optedIn={customer.marketingOptIn}
          since={customer.marketingOptInMs === null ? null : dateTimeInZone(customer.marketingOptInMs, tz)}
          canRevoke={editable}
        />
      </SectionCard>

      <SectionCard
        title="Reservas"
        intro={
          history.total > HISTORY_LIMIT
            ? `De la más reciente a la más antigua. Se ven las ${HISTORY_LIMIT} últimas de ${history.total}.`
            : 'De la más reciente a la más antigua.'
        }
      >
        {history.items.length === 0 ? (
          <p className="text-muted">Sin reservas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">Reservas de {customer.name}</caption>
              <thead className="border-b-2 border-ink/15">
                <tr>
                  <th scope="col" className="py-2 pr-3">Fecha y hora</th>
                  <th scope="col" className="py-2 pr-3">Personas</th>
                  <th scope="col" className="py-2 pr-3">Estado</th>
                  <th scope="col" className="py-2 pr-3">Origen</th>
                  <th scope="col" className="py-2">
                    <span className="sr-only">Enlace</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((r) => {
                  const when = dateTimeInZone(r.startMs, tz);
                  return (
                    <tr key={r.id} className="border-b border-ink/10 last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap">{when}</td>
                      <td className="py-2 pr-3">{r.partySize}</td>
                      <td className="py-2 pr-3">
                        <ReservationStatusBadge status={r.status} />
                      </td>
                      <td className="py-2 pr-3">{SOURCE_LABELS_ES[r.source]}</td>
                      <td className="py-2">
                        <Link href={`/panel/${restaurantId}/reservas/${r.id}`} aria-label={`Ver la reserva del ${when}`} className={linkClass}>
                          Ver la reserva
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {isAdmin && !ctx.readOnly && (
        <SectionCard
          title="Sus datos personales"
          intro="Si el cliente te pide sus datos o que los borres, hazlo desde aquí. Queda anotado en el registro."
        >
          {!anonymized && (
            <form method="post" action={`${base}/${customer.id}/datos`}>
              <button type="submit" className={buttonClass('secondary')}>
                Descargar sus datos (PDF)
              </button>
            </form>
          )}
          <EraseCustomer
            restaurantId={restaurantId}
            customerId={customer.id}
            anonymizedText={anonymized ? `Datos borrados el ${dateInZone(customer.anonymizedMs as number, tz)}.` : null}
            blockers={blockers}
          />
        </SectionCard>
      )}
    </div>
  );
}
