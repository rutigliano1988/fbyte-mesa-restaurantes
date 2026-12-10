import { countText } from './format';

/** Un dato de un gráfico: etiqueta entera (tabla y nombre accesible), etiqueta corta (eje) y valor. */
export type ChartDatum = { label: string; shortLabel: string; value: number };

/** Una barra en coordenadas del dibujo (origen arriba a la izquierda). */
export type Bar = { x: number; y: number; width: number; height: number };

/** El tope del eje: el primer 1, 2 o 5 × 10ⁿ que no es menor que el máximo (al menos 1). */
export function niceMax(max: number): number {
  if (!(max > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5, 10]) if (step * power >= max) return step * power;
  return 10 * power;
}

/** Marcas del eje: 0, la mitad (si es un número entero) y el tope. */
export function ticks(max: number): number[] {
  return max % 2 === 0 ? [0, max / 2, max] : [0, max];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Barras verticales repartidas en el ancho: cada una centrada en su hueco, con un margen (como mucho `gap`, y nada si el
 * hueco es estrecho), un ancho máximo (`maxBar`, por defecto 1/6 del ancho, para que una sola barra no ocupe todo) y una
 * altura proporcional al tope. Coordenadas con 2 decimales como mucho.
 */
export function barLayout(
  values: readonly number[],
  box: { width: number; height: number; gap?: number; maxBar?: number },
  max = niceMax(Math.max(0, ...values)),
): Bar[] {
  if (values.length === 0) return [];
  const slot = box.width / values.length;
  const gap = slot > 8 ? Math.min(box.gap ?? 4, slot * 0.3) : 0;
  const width = Math.min(slot - gap, box.maxBar ?? box.width / 6);
  return values.map((v, i) => {
    const height = (Math.max(0, v) / max) * box.height;
    return { x: round2(i * slot + (slot - width) / 2), y: round2(box.height - height), width: round2(width), height: round2(height) };
  });
}

/** Cada cuántas barras se escribe la etiqueta del eje para que no se pisen (como mucho `maxLabels`). */
export function labelStep(count: number, maxLabels = 12): number {
  return Math.max(1, Math.ceil(count / maxLabels));
}

/** Mínimo de caracteres (con la «…») que dejamos al recortar una etiqueta: menos, ya no se entiende. */
const MIN_TRIMMED_CHARS = 5;

/**
 * Etiquetas del eje según el ancho real (`slot`: lo que mide el hueco de cada barra; `charW`: lo que ocupa un carácter).
 * Si la más larga cabe en su hueco, salen todas; si no, se recortan al hueco con «…» (siempre que queden al menos
 * `MIN_TRIMMED_CHARS` caracteres); y si ni así caben, se aclaran (una de cada `labelStep`). Devuelve, por barra, el texto o
 * `null` si esa barra no lleva etiqueta.
 */
export function axisLabels(labels: readonly string[], slot: number, charW: number, pad = 4): (string | null)[] {
  const widest = Math.max(0, ...labels.map((l) => [...l].length));
  const room = Math.floor((slot - pad) / charW);
  if (widest <= room) return [...labels];
  if (room >= MIN_TRIMMED_CHARS) return labels.map((l) => ([...l].length <= room ? l : `${[...l].slice(0, room - 1).join('').trimEnd()}…`));
  const step = labelStep(labels.length, Math.max(1, Math.floor((slot * labels.length) / (widest * charW + pad))));
  return labels.map((l, i) => (i % step === 0 ? l : null));
}

/**
 * Lo que dice el gráfico, para su nombre accesible: «Comensales por día: 40 comensales en total; el máximo, 18
 * (09/12/2026).» Sin datos: «Comensales por día: sin datos en este periodo.»
 */
export function chartSummary(title: string, data: readonly { label: string; value: number }[], unit: { one: string; many: string }): string {
  const total = data.reduce((n, d) => n + d.value, 0);
  if (total === 0) return `${title}: sin datos en este periodo.`;
  const top = data.reduce((best, d) => (d.value > best.value ? d : best), data[0]);
  return `${title}: ${countText(total, unit.one, unit.many)} en total; el máximo, ${countText(top.value, unit.one, unit.many)} (${top.label}).`;
}
