import { barLayout, chartSummary, labelStep, niceMax, ticks, type ChartDatum } from '@/lib/stats/chart';
import { formatInt } from '@/lib/stats/format';

// Dibujo en unidades del viewBox (se escala al ancho de la tarjeta).
const WIDTH = 640;
const HEIGHT = 240;
const LEFT = 44;
const TOP = 16;
const BOTTOM = 28;
const PLOT_W = WIDTH - LEFT - 8;
const PLOT_H = HEIGHT - TOP - BOTTOM;
/** Con pocas barras, la cifra va encima de cada una. */
const MAX_VALUE_LABELS = 12;

const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/**
 * Gráfico de barras en SVG propio: título visible, role="img" con un nombre accesible que empieza por el título y dice
 * el total y el máximo, y debajo «Ver datos» con la tabla (en una región desplazable con el teclado). Barras en navy de
 * FByte (11,8:1 sobre blanco); los textos, en ink y muted.
 */
export function BarChart({
  id,
  title,
  data,
  unit,
  labelHeader,
  valueHeader,
}: {
  id: string;
  title: string;
  data: readonly ChartDatum[];
  unit: { one: string; many: string };
  labelHeader: string;
  valueHeader: string;
}) {
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const bars = barLayout(
    data.map((d) => d.value),
    { width: PLOT_W, height: PLOT_H, gap: 12 },
    max,
  );
  const step = labelStep(data.length);
  const summary = chartSummary(title, data, unit);
  return (
    <section aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col gap-3 rounded-[6px] border-2 border-ink/15 bg-white p-4">
      <h3 id={`${id}-title`} className="font-extrabold">
        {title}
      </h3>
      <svg role="img" aria-label={summary} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full">
        {ticks(max).map((t) => {
          const y = TOP + PLOT_H - (t / max) * PLOT_H;
          return (
            <g key={t}>
              <line x1={LEFT} x2={WIDTH - 8} y1={y} y2={y} className="stroke-ink/15" strokeWidth={1} />
              <text x={LEFT - 6} y={y + 4} textAnchor="end" fontSize={12} className="fill-muted">
                {formatInt(t)}
              </text>
            </g>
          );
        })}
        {bars.map((b, i) => (
          <rect key={data[i].label} x={LEFT + b.x} y={TOP + b.y} width={b.width} height={b.height} className="fill-navy" />
        ))}
        {data.length <= MAX_VALUE_LABELS &&
          bars.map((b, i) => (
            <text key={data[i].label} x={LEFT + b.x + b.width / 2} y={TOP + b.y - 4} textAnchor="middle" fontSize={12} className="fill-ink font-bold">
              {formatInt(data[i].value)}
            </text>
          ))}
        {bars.map((b, i) =>
          i % step === 0 ? (
            <text key={data[i].label} x={LEFT + b.x + b.width / 2} y={HEIGHT - 8} textAnchor="middle" fontSize={12} className="fill-ink">
              {data[i].shortLabel}
            </text>
          ) : null,
        )}
      </svg>
      <details className="text-sm">
        <summary className={`cursor-pointer rounded-[4px] font-bold text-navy ${focusRing}`}>
          Ver datos<span className="sr-only"> de {title.toLowerCase()}</span>
        </summary>
        <div role="region" aria-label={`Datos de ${title.toLowerCase()}`} tabIndex={0} className={`mt-2 max-h-80 overflow-auto rounded-[6px] border-2 border-ink/15 ${focusRing}`}>
          <table className="w-full text-left">
            <caption className="sr-only">{title}</caption>
            <thead className="border-b-2 border-ink/15 bg-paper">
              <tr>
                <th scope="col" className="px-3 py-2">
                  {labelHeader}
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  {valueHeader}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.label} className="border-b border-ink/10 last:border-0">
                  <th scope="row" className="px-3 py-1.5 font-normal">
                    {d.label}
                  </th>
                  <td className="px-3 py-1.5 text-right">{formatInt(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
