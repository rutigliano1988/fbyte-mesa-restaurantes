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

  it('el texto del SVG se lee en un móvil: viewBox estrecho y fuente de 14 unidades', () => {
    const html = render();
    expect(html).toContain('viewBox="0 0 360 200"');
    expect(html).not.toMatch(/font-size="(?:[0-9]|1[0-3])"/);
  });

  it('con valores altos la marca de 6 cifras cabe en el margen izquierdo', () => {
    const html = render([{ label: 'Lunes', shortLabel: 'lun', value: 100000 }]);
    const m = html.match(/<text x="([\d.]+)" y="[\d.]+" text-anchor="end"[^>]*>100\.000<\/text>/);
    expect(m).not.toBeNull();
    expect(Number(m![1]) - 7 * 8.4).toBeGreaterThanOrEqual(0);
  });

  it('con un solo dato la barra no ocupa todo el ancho', () => {
    const html = render([{ label: 'Lunes', shortLabel: 'lun', value: 5 }]);
    const w = Number(html.match(/<rect [^>]*width="([\d.]+)"/)![1]);
    expect(w).toBeLessThanOrEqual(60);
  });

  it('etiquetas repetidas no repiten claves ni se pierden barras', () => {
    const dup = [
      { label: 'Cena', shortLabel: 'Cena', value: 3 },
      { label: 'Cena', shortLabel: 'Cena', value: 4 },
    ];
    const html = render(dup);
    expect(html.match(/<rect /g)).toHaveLength(2);
    expect(html.match(/<tr class=/g)).toHaveLength(2);
  });

  describe('etiquetas del eje según el ancho', () => {
    const axisTexts = (html: string) =>
      [...html.matchAll(/<text x="([\d.]+)" y="192" text-anchor="middle" font-size="14" class="fill-ink">([^<]*)<\/text>/g)].map((m) => ({
        x: Number(m[1]),
        text: m[2],
      }));
    const expectInsideAndApart = (html: string) => {
      const boxes = axisTexts(html).map(({ x, text }) => ({ from: x - ([...text].length * 8.4) / 2, to: x + ([...text].length * 8.4) / 2 }));
      for (const b of boxes) {
        expect(b.from).toBeGreaterThanOrEqual(0);
        expect(b.to).toBeLessThanOrEqual(360);
      }
      boxes.slice(1).forEach((b, i) => expect(b.from).toBeGreaterThanOrEqual(boxes[i].to));
    };

    it('los 7 días de la semana salen enteros', () => {
      const week = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d, i) => ({ label: d, shortLabel: d, value: i + 1 }));
      const html = render(week);
      expect(axisTexts(html).map((t) => t.text)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']);
      expectInsideAndApart(html);
    });

    it('5 servicios con nombres largos: recortados al hueco, dentro del dibujo y sin pisarse; el nombre entero, en la tabla', () => {
      const names = ['Desayunos de empresa', 'Comida del domingo', 'Cena de Nochebuena', 'Brunch especial', 'Fuera de horario'];
      const data = names.map((n, i) => ({ label: n, shortLabel: n.length <= 12 ? n : `${n.slice(0, 11)}…`, value: i + 1 }));
      const html = render(data);
      const texts = axisTexts(html);
      expect(texts).toHaveLength(5);
      expect(texts.some((t) => t.text.endsWith('…'))).toBe(true);
      expectInsideAndApart(html);
      expect(html).toContain('>Desayunos de empresa</th>');
    });

    it('con 366 días sigue aclarando y ninguna etiqueta se sale', () => {
      const year = Array.from({ length: 366 }, (_, i) => ({ label: `Día ${i}`, shortLabel: '07/12', value: i % 5 }));
      const html = render(year);
      const n = axisTexts(html).length;
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(12);
      expectInsideAndApart(html);
    });
  });
});
