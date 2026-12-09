import type { Metadata } from 'next';
import Link from 'next/link';
import { BarChart } from '@/components/stats/BarChart';
import { MenuViews } from '@/components/stats/MenuViews';
import { PeriodPicker } from '@/components/stats/PeriodPicker';
import { ServiceTable } from '@/components/stats/ServiceTable';
import { StatCard } from '@/components/stats/StatCard';
import { buttonClass } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getRestaurantFacts } from '@/lib/customers/data';
import { todayInTimeZone } from '@/lib/schedule';
import { getRestaurantStats } from '@/lib/stats/data';
import { countText, formatInt, formatLead, formatRatio, variation } from '@/lib/stats/format';
import { parsePeriod, periodDays, periodTitle, rangeText } from '@/lib/stats/period';
import { coversByDay, coversByService, coversBySource, coversByWeekday } from '@/lib/stats/series';

export const metadata: Metadata = { title: 'Estadísticas' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';
const COVERS = { one: 'comensal', many: 'comensales' };

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId } = await params;
  const sp = await searchParams;
  const ctx = await requirePanelAccess(restaurantId, 'stats.view');
  const facts = await getRestaurantFacts(restaurantId);
  const period = parsePeriod(sp, todayInTimeZone(facts.timeZone));
  const stats = await getRestaurantStats(restaurantId, period);
  const base = `/panel/${restaurantId}/estadisticas`;
  // FByte en soporte (y un restaurante desactivado) ve, pero no exporta.
  const canExport = !ctx.readOnly && ctx.restaurant.status !== 'disabled';
  const t = stats.totals;
  const prev = stats.previous;
  const days = periodDays(stats);
  const overFull = (t.occupancy ?? 0) > 1 || stats.byService.some((s) => (s.occupancy ?? 0) > 1);

  const cards = [
    {
      label: 'Reservas',
      value: formatInt(t.reservations),
      change: variation(t.reservations, prev.reservations),
      before: formatInt(prev.reservations),
      detail: 'Confirmadas, en mesa y finalizadas',
    },
    { label: 'Comensales', value: formatInt(t.covers), change: variation(t.covers, prev.covers), before: formatInt(prev.covers) },
    {
      label: 'Ocupación media',
      value: formatRatio(t.occupancy),
      change: variation(t.occupancy, prev.occupancy),
      before: formatRatio(prev.occupancy),
    },
    {
      label: 'Tasa de cancelación',
      value: formatRatio(t.cancellationRate),
      change: variation(t.cancellationRate, prev.cancellationRate),
      before: formatRatio(prev.cancellationRate),
      detail: countText(t.cancelled, 'cancelada', 'canceladas'),
    },
    {
      label: 'Tasa de no-show',
      value: formatRatio(t.noShowRate),
      change: variation(t.noShowRate, prev.noShowRate),
      before: formatRatio(prev.noShowRate),
      detail: countText(t.noShows, 'no-show', 'no-shows'),
    },
    {
      label: 'Antelación media',
      value: formatLead(t.avgLeadMinutes),
      change: variation(t.avgLeadMinutes, prev.avgLeadMinutes),
      before: formatLead(prev.avgLeadMinutes),
      detail: 'Sin contar los walk-ins',
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Estadísticas</h1>
        <p className="text-muted">Cómo va tu restaurante: reservas, comensales, ocupación y visitas a la carta.</p>
      </header>
      {sp.aviso === 'error-exportar' && <Notice tone="error">No hemos podido preparar el archivo. Vuelve a intentarlo en un momento.</Notice>}

      <PeriodPicker base={base} period={period} />

      <section aria-labelledby="stats-summary" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="stats-summary" className="text-xl font-extrabold">
            {periodTitle(period)}
          </h2>
          <p className="text-sm text-muted">
            {days === 1 ? 'Día' : 'Días'} de servicio {rangeText(stats)}. Se compara con {days === 1 ? 'el día anterior' : `los ${days} días anteriores`},{' '}
            {rangeText({ from: stats.previousFrom, to: stats.previousTo })}.
          </p>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <StatCard key={c.label} {...c} />
          ))}
        </dl>
        {t.pending > 0 && (
          <p className="text-sm">
            <span className="font-bold">Pendientes ahora:</span> {countText(t.pending, 'reserva', 'reservas')} de este periodo{' '}
            {t.pending === 1 ? 'espera' : 'esperan'} confirmación y no {t.pending === 1 ? 'cuenta' : 'cuentan'} en las cifras.{' '}
            <Link href={`/panel/${restaurantId}/reservas`} className={linkClass}>
              Ir a Reservas
            </Link>
          </p>
        )}
        <div className="flex flex-col gap-1 text-sm text-muted">
          {stats.capacity > 0 ? (
            <p>
              Ocupación: comensales de cada servicio entre las plazas de tus mesas activas ({countText(stats.capacity, 'plaza', 'plazas')}). Solo
              cuentan los servicios hasta hoy.
            </p>
          ) : (
            <p>Sin mesas activas no podemos calcular la ocupación.</p>
          )}
          {overFull && <p className="font-bold text-ink">Pasa del 100{'\u00a0'}%: alguna mesa se ha usado más de una vez en el mismo servicio.</p>}
        </div>
      </section>

      <section aria-labelledby="stats-covers" className="flex flex-col gap-4">
        <h2 id="stats-covers" className="text-xl font-extrabold">
          Comensales
        </h2>
        {t.covers === 0 ? (
          <p className="text-muted">No hay comensales en este periodo.</p>
        ) : (
          // Cada gráfico, con un tope de ancho: el dibujo es de 360 × 200 y en una tarjeta ancha saldría enorme.
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="mx-auto w-full max-w-[480px] lg:col-span-2">
              <BarChart id="c-dia" title="Comensales por día" data={coversByDay(stats.byDay)} unit={COVERS} labelHeader="Día" valueHeader="Comensales" />
            </div>
            <div className="mx-auto w-full max-w-[480px]">
              <BarChart
                id="c-semana"
                title="Comensales por día de la semana"
                data={coversByWeekday(stats.byWeekday)}
                unit={COVERS}
                labelHeader="Día de la semana"
                valueHeader="Comensales"
              />
            </div>
            <div className="mx-auto w-full max-w-[480px]">
              <BarChart
                id="c-servicio"
                title="Comensales por servicio"
                data={coversByService(stats.byService, t.outside)}
                unit={COVERS}
                labelHeader="Servicio"
                valueHeader="Comensales"
              />
            </div>
            <div className="mx-auto w-full max-w-[480px]">
              <BarChart id="c-origen" title="Comensales por origen" data={coversBySource(stats.bySource)} unit={COVERS} labelHeader="Origen" valueHeader="Comensales" />
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="stats-services" className="flex flex-col gap-3">
        <h2 id="stats-services" className="text-xl font-extrabold">
          Ocupación por servicio
        </h2>
        <ServiceTable services={stats.byService} outside={t.outside} />
      </section>

      <MenuViews menus={stats.menus} since={stats.menuViewsSince} />

      {canExport && (
        <form method="post" action={`${base}/exportar`} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="desde" value={stats.from} />
          <input type="hidden" name="hasta" value={stats.to} />
          <button type="submit" className={buttonClass('secondary')}>
            Exportar a CSV
          </button>
          <p className="text-sm text-muted">Una fila por día: reservas, comensales, cancelaciones, no-shows, origen y visitas a la carta.</p>
        </form>
      )}
    </div>
  );
}
