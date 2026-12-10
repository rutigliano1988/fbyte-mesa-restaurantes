import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { SOURCE_LABELS_ES } from '@/lib/reservations/codes';
import { addDays } from '@/lib/reservations/time';
import { countText, formatInt, monthTitle, variation, variationText } from '@/lib/stats/format';
import type { PlatformStats } from '@/lib/stats/rows';

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/** Métricas globales de la portada de /admin (solo FByte): reservas de este mes y del pasado, por origen y los 5 primeros. */
export function PlatformMetrics({ stats }: { stats: PlatformStats | null }) {
  if (!stats) return <Notice tone="error">No hemos podido cargar las métricas de reservas. Recarga la página en un momento.</Notice>;
  const thisMonth = monthTitle(stats.month);
  const lastMonth = monthTitle(addDays(stats.month, -1));
  const { arrow, text } = variationText(variation(stats.thisMonth, stats.lastMonth));
  return (
    <section aria-labelledby="admin-metrics" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="admin-metrics" className="text-xl font-extrabold">
          Reservas en todos los restaurantes
        </h2>
        <p className="text-sm text-muted">Confirmadas, en mesa y finalizadas, por la fecha de la reserva (hora de Madrid). El mes entero, también lo que queda.</p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Card>
          <dt className="text-sm font-bold text-muted">Este mes ({thisMonth}, en curso)</dt>
          <dd className="mt-2 text-4xl font-black">{formatInt(stats.thisMonth)}</dd>
          <dd className="mt-1 text-sm">
            {arrow && <span aria-hidden="true">{arrow} </span>}
            <span className="font-bold">{text}</span>
            <span className="text-muted"> frente al mes pasado completo</span>
          </dd>
        </Card>
        <Card>
          <dt className="text-sm font-bold text-muted">Mes pasado ({lastMonth})</dt>
          <dd className="mt-2 text-4xl font-black">{formatInt(stats.lastMonth)}</dd>
        </Card>
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h3 className="font-extrabold">Por origen, este mes</h3>
          <ul className="mt-3 flex flex-col gap-1">
            {stats.bySource.map((s) => (
              <li key={s.source} className="flex justify-between gap-4">
                <span>{SOURCE_LABELS_ES[s.source]}</span>
                <span className="font-bold">{formatInt(s.reservations)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h3 className="font-extrabold">Los que más reservan, este mes</h3>
          {stats.top.length === 0 ? (
            <p className="mt-3 text-muted">Todavía no hay reservas este mes.</p>
          ) : (
            <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5">
              {stats.top.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/restaurantes/${r.id}`} className={linkClass}>
                    {r.name}
                  </Link>{' '}
                  · {countText(r.reservations, 'reserva', 'reservas')}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </section>
  );
}
