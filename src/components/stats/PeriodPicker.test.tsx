import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// next/form necesita el router de Next: en la prueba, un <form> normal.
vi.mock('next/form', () => ({ default: (props: ComponentProps<'form'>) => <form {...props} /> }));

const { PeriodPicker } = await import('./PeriodPicker');

const base = '/panel/r1/estadisticas';
/** El <a …>texto</a> de un enlace (sus atributos, en el orden que sea). */
const anchor = (html: string, label: string) => html.match(new RegExp(`<a [^>]*>${label}</a>`))?.[0] ?? '';

describe('PeriodPicker', () => {
  it('atajos como enlaces; el elegido, con aria-current', () => {
    const html = renderToStaticMarkup(<PeriodPicker base={base} period={{ preset: '7', from: '2026-12-03', to: '2026-12-09' }} />);
    expect(html).toContain('<nav aria-label="Periodo">');
    for (const [href, label] of [
      [`${base}?periodo=este-mes`, 'Este mes'],
      [`${base}?periodo=mes-pasado`, 'Mes pasado'],
      [`${base}?periodo=7`, 'Últimos 7 días'],
      [base, 'Últimos 30 días'],
      [`${base}?periodo=90`, 'Últimos 90 días'],
    ]) {
      expect(anchor(html, label), label).toContain(`href="${href}"`);
    }
    expect(anchor(html, 'Últimos 7 días')).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('dos fechas a mano en un formulario GET con etiquetas y las fechas del periodo que se ve', () => {
    const html = renderToStaticMarkup(<PeriodPicker base={base} period={{ preset: null, from: '2026-01-01', to: '2026-01-31' }} />);
    expect(html).toMatch(new RegExp(`<form aria-label="Elegir fechas"[^>]*action="${base}"`));
    expect(html).toContain('<label for="f-desde" class="text-sm font-bold">Desde</label>');
    expect(html).toMatch(/<input id="f-desde" type="date" required="" min="2000-01-01" max="2100-12-31"[^>]*name="desde" value="2026-01-01"\/>/);
    expect(html).toMatch(/<input id="f-hasta" type="date"[^>]*name="hasta" value="2026-01-31"\/>/);
    expect(html).toContain('>Ver estas fechas</button>');
    expect(html).not.toContain('aria-current');
  });
});
