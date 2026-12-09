import { axisLabels, barLayout, chartSummary, niceMax, ticks, type ChartDatum } from '@/lib/stats/chart';
import { formatInt } from '@/lib/stats/format';

// Dibujo en unidades del viewBox. Es estrecho a propósito: en una tarjeta de ~300 px la escala es ~0,85 y una fuente de
// 14 unidades se lee a ~12 px reales (con un viewBox de 640 quedaba en ~6 px).
const WIDTH = 360;
const HEIGHT = 200;
const TOP = 20;
const BOTTOM = 28;
const RIGHT = 8;
const PLOT_H = HEIGHT - TOP - BOTTOM;
const FONT = 14;
/** Ancho aproximado de un carácter a `FONT`. */
const CHAR_W = 8.4;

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
  const tickLabels = ticks(max).map((t) => ({ t, text: formatInt(t) }));
  // El margen izquierdo se ajusta a la marca más larga («100.000» no se sale).
  const left = Math.ceil(Math.max(...tickLabels.map((l) => l.text.length)) * CHAR_W) + 12;
  const plotW = WIDTH - left - RIGHT;
  const bars = barLayout(
    data.map((d) => d.value),
    { width: plotW, height: PLOT_H, gap: 8 },
    max,
  );
  const axis = axisLabels(
    data.map((d) => d.shortLabel),
    plotW / Math.max(1, data.length),
    CHAR_W,
  );
  // La cifra va encima de cada barra solo si cabe en su hueco.
  const widestValue = Math.max(...data.map((d) => formatInt(d.value).length), 1) * CHAR_W;
  const showValues = data.length > 0 && plotW / data.length >= widestValue + 4;
  const summary = chartSummary(title, data, unit);
  return (
    <section aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col gap-3 rounded-[6px] border-2 border-ink/15 bg-white p-4">
      <h3 id={`${id}-title`} className="font-extrabold">
        {title}
      </h3>
      <svg role="img" aria-label={summary} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full">
        {tickLabels.map(({ t, text }) => {
          const y = TOP + PLOT_H - (t / max) * PLOT_H;
          return (
            <g key={t}>
              <line x1={left} x2={WIDTH - RIGHT} y1={y} y2={y} className="stroke-ink/15" strokeWidth={1} />
              <text x={left - 6} y={y + 5} textAnchor="end" fontSize={FONT} className="fill-muted">
                {text}
              </text>
            </g>
          );
        })}
        {bars.map((b, i) => (
          <rect key={`b${i}`} x={left + b.x} y={TOP + b.y} width={b.width} height={b.height} className="fill-navy" />
        ))}
        {showValues &&
          bars.map((b, i) => (
            <text key={`v${i}`} x={left + b.x + b.width / 2} y={TOP + b.y - 4} textAnchor="middle" fontSize={FONT} className="fill-ink font-bold">
              {formatInt(data[i].value)}
            </text>
          ))}
        {bars.map((b, i) => {
          const text = axis[i];
          const x = left + b.x + b.width / 2;
          // Ninguna etiqueta se sale del dibujo (las de los extremos, centradas, son las que podrían).
          const half = ((text ? [...text].length : 0) * CHAR_W) / 2;
          return text && x - half >= 0 && x + half <= WIDTH ? (
            <text key={`l${i}`} x={x} y={HEIGHT - 8} textAnchor="middle" fontSize={FONT} className="fill-ink">
              {text}
            </text>
          ) : null;
        })}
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
              {data.map((d, i) => (
                <tr key={`${i}-${d.label}`} className="border-b border-ink/10 last:border-0">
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
