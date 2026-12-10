import { describe, expect, it } from 'vitest';
import { axisLabels, barLayout, chartSummary, labelStep, niceMax, ticks } from './chart';

describe('geometría de los gráficos', () => {
  it('tope del eje: 1, 2 o 5 × 10ⁿ, al menos 1', () => {
    expect([0, -3, 0.5, 1, 2, 3, 7, 10, 12, 18, 40, 101, 999].map(niceMax)).toEqual([1, 1, 1, 1, 2, 5, 10, 10, 20, 20, 50, 200, 1000]);
  });

  it('marcas: 0, la mitad si es entera y el tope', () => {
    expect(ticks(20)).toEqual([0, 10, 20]);
    expect(ticks(1)).toEqual([0, 1]);
    expect(ticks(5)).toEqual([0, 5]);
  });

  it('barras proporcionales al tope, cada una en su hueco con margen', () => {
    expect(barLayout([0, 5, 10], { width: 300, height: 100 })).toEqual([
      { x: 25, y: 100, width: 50, height: 0 },
      { x: 125, y: 50, width: 50, height: 50 },
      { x: 225, y: 0, width: 50, height: 100 },
    ]);
    expect(barLayout([3], { width: 100, height: 50 }, 6)).toEqual([{ x: 41.67, y: 25, width: 16.67, height: 25 }]);
    expect(barLayout([], { width: 100, height: 50 })).toEqual([]);
  });

  it('con un solo dato la barra no ocupa todo el ancho: tiene un máximo y va centrada', () => {
    const [bar] = barLayout([7], { width: 300, height: 100 });
    expect(bar.width).toBe(50);
    expect(bar.x).toBe(125);
    expect(barLayout([7], { width: 300, height: 100, maxBar: 30 })[0]).toMatchObject({ x: 135, width: 30 });
  });

  it('con muchas barras (un año) no hay margen y nada se sale del dibujo', () => {
    const bars = barLayout(Array.from({ length: 366 }, (_, i) => i % 7), { width: 600, height: 200 });
    expect(bars).toHaveLength(366);
    expect(bars[1].x - bars[0].x).toBeCloseTo(600 / 366, 1);
    expect(bars.every((b) => b.width > 0 && b.x + b.width <= 600.01 && b.y >= 0 && b.y + b.height <= 200.01)).toBe(true);
  });

  it('etiquetas del eje: como mucho 12', () => {
    expect(labelStep(7)).toBe(1);
    expect(labelStep(12)).toBe(1);
    expect(labelStep(30)).toBe(3);
    expect(labelStep(366)).toBe(31);
  });

  it('resumen para el nombre accesible: total y máximo, o «sin datos»', () => {
    const unit = { one: 'comensal', many: 'comensales' };
    expect(
      chartSummary('Comensales por día', [
        { label: '07/12/2026', value: 12 },
        { label: '08/12/2026', value: 18 },
        { label: '09/12/2026', value: 18 },
      ], unit),
    ).toBe('Comensales por día: 48 comensales en total; el máximo, 18 comensales (08/12/2026).');
    expect(chartSummary('Comensales por origen', [{ label: 'Online', value: 1 }], unit)).toBe(
      'Comensales por origen: 1 comensal en total; el máximo, 1 comensal (Online).',
    );
    expect(chartSummary('Comensales por día', [{ label: 'x', value: 0 }], unit)).toBe('Comensales por día: sin datos en este periodo.');
    expect(chartSummary('Comensales por día', [], unit)).toBe('Comensales por día: sin datos en este periodo.');
  });
});

describe('etiquetas del eje', () => {
  const six = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

  it('si la más larga cabe en su hueco, salen todas tal cual', () => {
    expect(axisLabels(['Comida', 'Cena'], 74, 10)).toEqual(['Comida', 'Cena']);
  });

  it('si no cabe, recorta con «…» las que sobran y deja las cortas', () => {
    expect(axisLabels(['Mediodía largo', 'Cena'], 104, 10)).toEqual(['Mediodía…', 'Cena']);
  });

  it('si ni recortadas caben, aclara: una etiqueta de cada tres', () => {
    expect(axisLabels(six, 34, 10)).toEqual(['Lunes', null, null, 'Jueves', null, null]);
  });

  it('sin etiquetas, nada; con una sola, sale aunque no quepa', () => {
    expect(axisLabels([], 34, 10)).toEqual([]);
    expect(axisLabels(['Fuera de horario'], 34, 10)).toEqual(['Fuera de horario']);
  });

  it('al recortar no deja un espacio antes de «…»', () => {
    expect(axisLabels(['Fuera de horario', 'Cena'], 74, 10)).toEqual(['Fuera…', 'Cena']);
  });
});
