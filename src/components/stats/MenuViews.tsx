import { formatDateEs } from '@/lib/schedule';
import { countText } from '@/lib/stats/format';
import type { StatsMenu } from '@/lib/stats/rows';

/** Visitas a cada carta en el periodo, de más a menos, con desde cuándo se cuentan. */
export function MenuViews({ menus, since }: { menus: readonly StatsMenu[]; since: string }) {
  return (
    <section aria-labelledby="stats-menus" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="stats-menus" className="text-xl font-extrabold">
          Visitas a la carta
        </h2>
        <p className="text-sm text-muted">
          Cuántas veces se ha abierto cada carta en tu web en este periodo. Se cuentan desde el {formatDateEs(since)}.
        </p>
      </div>
      {menus.length === 0 ? (
        <p className="text-muted">No hay visitas a la carta en este periodo.</p>
      ) : (
        <ol className="flex flex-col rounded-[6px] border-2 border-ink/15 bg-white">
          {menus.map((m) => (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-ink/10 px-4 py-2 last:border-0">
              <span className="font-bold">
                {m.name}
                {!m.active && <span className="font-normal text-muted"> (desactivada)</span>}
              </span>
              <span>{countText(m.views, 'visita', 'visitas')}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
