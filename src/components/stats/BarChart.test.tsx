import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChartDatum } from '@/lib/stats/chart';
import { BarChart } from './BarChart';

const unit = { one: 'comensal', many: 'comensales' };
const days: ChartDatum[] = [
  { label: 'Lunes 07/12/2026', shortLabel: '07/12', value: 12 },
  { label: 'Martes 08/12/2026', shortLabel: '08/12', value: 10 },
  { label: 'Miércoles 09/12/2026', shortLabel: '09/12', value: 18 },
];

const render = (data: ChartDatum[] = days) =>
  renderToStaticMarkup(<BarChart id="c-dia" title="Comensales por día" data={data} unit={unit} labelHeader="Día" valueHeader="Comensales" />);

describe('BarChart', () => {
  it('título visible y SVG con role="img" cuyo nombre empieza por el título y dice el total y el máximo', () => {
    const html = render();
    expect(html).toContain('<section aria-labelledby="c-dia-title"');
    expect(html).toContain('<h3 id="c-dia-title" class="font-extrabold">Comensales por día</h3>');
    expect(html).toContain(
      '<svg role="img" aria-label="Comensales por día: 40 comensales en total; el máximo, 18 comensales (Miércoles 09/12/2026)."',
    );
  });

  it('una barra navy por dato, la cifra encima y la etiqueta corta debajo', () => {
    const html = render();
    expect(html.match(/<rect [^>]*class="fill-navy"/g)).toHaveLength(3);
    expect(html).toContain('>07/12</text>');
    expect(html).toContain('>18</text>');
  });

  it('«Ver datos»: tabla con encabezados, en una región con foco y nombre; el resumen empieza por el texto visible', () => {
    const html = render();
    expect(html).toContain('Ver datos<span class="sr-only"> de comensales por día</span></summary>');
    expect(html).toMatch(/<div role="region" aria-label="Datos de comensales por día" tabindex="0" class="[^"]*focus-visible:outline-3/);
    expect(html).toContain('<caption class="sr-only">Comensales por día</caption>');
    expect(html).toContain('<th scope="col" class="px-3 py-2">Día</th>');
    expect(html).toContain('<th scope="row" class="px-3 py-1.5 font-normal">Martes 08/12/2026</th><td class="px-3 py-1.5 text-right">10</td>');
  });

  it('con muchas barras (un año) no escribe las cifras y deja como mucho 12 etiquetas', () => {
    const year = Array.from({ length: 366 }, (_, i) => ({ label: `Día ${i}`, shortLabel: `d${i}`, value: i % 5 }));
    const html = render(year);
    expect(html.match(/<rect /g)).toHaveLength(366);
    expect(html.match(/>d\d+<\/text>/g)!.length).toBeLessThanOrEqual(12);
    expect(html).not.toContain('font-bold">4</text>');
  });

  it('sin datos: barras a cero y el nombre lo dice', () => {
    const html = render(days.map((d) => ({ ...d, value: 0 })));
    expect(html).toContain('aria-label="Comensales por día: sin datos en este periodo."');
    expect(html).toContain('height="0"');
  });
});
