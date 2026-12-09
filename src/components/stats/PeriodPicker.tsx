import Form from 'next/form';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { PERIOD_LABELS_ES, PERIOD_PRESETS, presetHref, type Period } from '@/lib/stats/period';

const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/**
 * Periodo de las estadísticas: atajos (enlaces, el elegido con aria-current) y dos fechas a mano (formulario GET: la
 * URL lleva ?desde=&hasta=). Las fechas del formulario son siempre las del periodo que se ve.
 */
export function PeriodPicker({ base, period }: { base: string; period: Period }) {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Periodo">
        <ul className="flex flex-wrap gap-2">
          {PERIOD_PRESETS.map((preset) => {
            const current = period.preset === preset;
            return (
              <li key={preset}>
                <Link
                  href={presetHref(base, preset)}
                  aria-current={current ? 'page' : undefined}
                  className={
                    `inline-block rounded-[6px] border-2 px-4 py-2 text-sm font-bold ${focusRing} ` +
                    (current ? 'border-ink bg-ink text-white' : 'border-ink/20 bg-white text-ink hover:bg-peach-soft')
                  }
                >
                  {PERIOD_LABELS_ES[preset]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* key: al cambiar de periodo (atajo o Atrás), el formulario vuelve a leer sus fechas. */}
      <Form key={`${period.from}/${period.to}`} action={base} aria-label="Elegir fechas" className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-desde" className="text-sm font-bold">
            Desde
          </label>
          <input id="f-desde" name="desde" type="date" required min="2000-01-01" max="2100-12-31" defaultValue={period.from} className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-hasta" className="text-sm font-bold">
            Hasta
          </label>
          <input id="f-hasta" name="hasta" type="date" required min="2000-01-01" max="2100-12-31" defaultValue={period.to} className={inputClass} />
        </div>
        <button type="submit" className={buttonClass('secondary')}>
          Ver estas fechas
        </button>
        <p className="basis-full text-sm text-muted">Como mucho, un año. Si las fechas no valen, ves los últimos 30 días.</p>
      </Form>
    </div>
  );
}
