import { formatInt, formatRatio } from '@/lib/stats/format';
import type { StatsService, StatsSummary } from '@/lib/stats/rows';

const cell = 'px-3 py-2 text-right';

/**
 * Reservas, comensales y ocupación de cada servicio (y «Fuera de horario», sin ocupación). Tabla en una región con foco
 * para desplazarla con el teclado en pantallas estrechas.
 */
export function ServiceTable({ services, outside }: { services: readonly StatsService[]; outside: StatsSummary['outside'] }) {
  if (services.length === 0 && outside.reservations === 0) {
    return <p className="text-muted">No hay servicios en este periodo. Revisa tu horario.</p>;
  }
  return (
    <div
      role="region"
      aria-label="Tabla de ocupación por servicio"
      tabIndex={0}
      className="overflow-x-auto rounded-[6px] border-2 border-ink/15 bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy"
    >
      <table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">Reservas, comensales y ocupación por servicio</caption>
        <thead className="border-b-2 border-ink/15 bg-paper">
          <tr>
            <th scope="col" className="px-3 py-2">
              Servicio
            </th>
            <th scope="col" className={cell}>
              Reservas
            </th>
            <th scope="col" className={cell}>
              Comensales
            </th>
            <th scope="col" className={cell}>
              Servicios abiertos
            </th>
            <th scope="col" className={cell}>
              Ocupación
            </th>
          </tr>
        </thead>
        <tbody>
          {services.map((s) => (
            <tr key={s.name} className="border-b border-ink/10 last:border-0">
              <th scope="row" className="px-3 py-2 font-bold">
                {s.name}
              </th>
              <td className={cell}>{formatInt(s.reservations)}</td>
              <td className={cell}>{formatInt(s.covers)}</td>
              <td className={cell}>{formatInt(s.openServices)}</td>
              <td className={`${cell} ${(s.occupancy ?? 0) > 1 ? 'font-bold' : ''}`}>{formatRatio(s.occupancy)}</td>
            </tr>
          ))}
          {outside.reservations > 0 && (
            <tr className="border-b border-ink/10 last:border-0">
              <th scope="row" className="px-3 py-2 font-bold">
                Fuera de horario
              </th>
              <td className={cell}>{formatInt(outside.reservations)}</td>
              <td className={cell}>{formatInt(outside.covers)}</td>
              <td className={cell}>—</td>
              <td className={cell}>—</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
