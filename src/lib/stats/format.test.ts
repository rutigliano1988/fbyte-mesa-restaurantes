import { describe, expect, it } from 'vitest';
import { countText, formatInt, formatLead, formatRatio, monthTitle, variation, variationText } from './format';

const NBSP = '\u00a0';

describe('formatos de las estadísticas', () => {
  it('números y porcentajes en castellano de España (la ocupación puede pasar del 100 %)', () => {
    expect(formatInt(12345)).toBe('12.345');
    expect(formatInt(0)).toBe('0');
    expect(formatRatio(0.8125)).toBe(`81${NBSP}%`);
    expect(formatRatio(1.3333)).toBe(`133${NBSP}%`);
    expect(formatRatio(0)).toBe(`0${NBSP}%`);
    expect(formatRatio(null)).toBe('—');
    expect(countText(1, 'reserva', 'reservas')).toBe('1 reserva');
    expect(countText(1500, 'reserva', 'reservas')).toBe('1500 reservas');
    expect(countText(15000, 'reserva', 'reservas')).toBe('15.000 reservas');
  });

  it('antelación: en horas por debajo de 2 días y en días desde ahí', () => {
    expect(formatLead(null)).toBe('—');
    expect(formatLead(0)).toBe('Menos de 1 h');
    expect(formatLead(59)).toBe('Menos de 1 h');
    expect(formatLead(60)).toBe('1 h');
    expect(formatLead(330)).toBe('6 h');
    expect(formatLead(2879)).toBe('48 h');
    expect(formatLead(2880)).toBe('2 días');
    expect(formatLead(10_000)).toBe('7 días');
  });

  it('variación: sube, baja, igual, nuevo (si antes era 0) y sin comparar (si falta un dato)', () => {
    expect(variation(46, 40)).toEqual({ kind: 'up', percent: 15 });
    expect(variation(30, 40)).toEqual({ kind: 'down', percent: 25 });
    expect(variation(1001, 1000)).toEqual({ kind: 'same', percent: 0 });
    expect(variation(5, 0)).toEqual({ kind: 'new', percent: null });
    expect(variation(0, 0)).toEqual({ kind: 'same', percent: 0 });
    expect(variation(0, 12)).toEqual({ kind: 'down', percent: 100 });
    expect(variation(null, 3)).toEqual({ kind: 'none', percent: null });
    expect(variation(0.5, null)).toEqual({ kind: 'none', percent: null });
    expect(variation(1.3333, 0.6667)).toEqual({ kind: 'up', percent: 100 });
  });

  it('texto de la variación: siempre con palabras (la flecha es solo un apoyo)', () => {
    expect(variationText({ kind: 'up', percent: 15 })).toEqual({ arrow: '▲', text: `Sube un 15${NBSP}%` });
    expect(variationText({ kind: 'down', percent: 25 })).toEqual({ arrow: '▼', text: `Baja un 25${NBSP}%` });
    expect(variationText({ kind: 'same', percent: 0 })).toEqual({ arrow: '=', text: 'Igual' });
    expect(variationText({ kind: 'new', percent: null })).toEqual({ arrow: '▲', text: 'Nuevo' });
    expect(variationText({ kind: 'none', percent: null })).toEqual({ arrow: null, text: 'Sin datos para comparar' });
    expect(variationText({ kind: 'up', percent: 1250 }).text).toBe(`Sube un 1250${NBSP}%`);
  });

  it('mes en castellano', () => {
    expect(monthTitle('2026-12-01')).toBe('diciembre de 2026');
    expect(monthTitle('2026-01-31')).toBe('enero de 2026');
  });
});
