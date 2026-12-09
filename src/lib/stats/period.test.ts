import { describe, expect, it } from 'vitest';
import { parsePeriod, periodDays, periodHref, periodTitle, presetHref, presetRange, previousPeriod, rangeText } from './period';

const TODAY = '2026-12-09';

describe('periodo de las estadísticas', () => {
  it('atajos: este mes (del 1 a hoy), mes pasado (entero) y los últimos 7, 30 y 90 días (hoy incluido)', () => {
    expect(presetRange('este-mes', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-09' });
    expect(presetRange('mes-pasado', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('mes-pasado', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetRange('mes-pasado', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(presetRange('7', TODAY)).toEqual({ from: '2026-12-03', to: TODAY });
    expect(presetRange('30', TODAY)).toEqual({ from: '2026-11-10', to: TODAY });
    expect(presetRange('90', TODAY)).toEqual({ from: '2026-09-11', to: TODAY });
    expect(presetRange('este-mes', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
  });

  it('lee ?periodo= y, si son válidas, ?desde=&hasta= (que mandan sobre el atajo)', () => {
    expect(parsePeriod({ periodo: '7' }, TODAY)).toEqual({ preset: '7', from: '2026-12-03', to: TODAY });
    expect(parsePeriod({ periodo: 'mes-pasado' }, TODAY)).toEqual({ preset: 'mes-pasado', from: '2026-11-01', to: '2026-11-30' });
    expect(parsePeriod({ desde: '2026-01-01', hasta: '2026-03-31', periodo: '7' }, TODAY)).toEqual({
      preset: null,
      from: '2026-01-01',
      to: '2026-03-31',
    });
    expect(parsePeriod({ desde: '2026-12-09', hasta: '2026-12-09' }, TODAY)).toEqual({ preset: null, from: TODAY, to: TODAY });
  });

  it('un año como mucho: 366 días valen (2024 es bisiesto) y 367 no', () => {
    expect(parsePeriod({ desde: '2024-01-01', hasta: '2024-12-31' }, TODAY).preset).toBeNull();
    expect(parsePeriod({ desde: '2025-01-01', hasta: '2026-01-01' }, TODAY).preset).toBeNull();
    expect(parsePeriod({ desde: '2025-01-01', hasta: '2026-01-02' }, TODAY).preset).toBe('30');
  });

  it('lo que no se entiende vale «Últimos 30 días» (o el atajo, si lo hay)', () => {
    const fallback = { preset: '30', from: '2026-11-10', to: TODAY };
    for (const sp of [
      {},
      { periodo: '14' },
      { periodo: ['7', '30'] },
      { periodo: 'ESTE-MES' },
      { desde: '2026-02-30', hasta: '2026-03-01' },
      { desde: '2026-03-10', hasta: '2026-03-01' },
      { desde: '2026-03-01' },
      { desde: ['2026-03-01', '2026-03-02'], hasta: '2026-03-05' },
      { desde: '1999-12-31', hasta: '2000-01-01' },
      { desde: '2100-12-31', hasta: '2101-01-01' },
      { desde: '26-03-01', hasta: '26-03-05' },
    ]) {
      expect(parsePeriod(sp, TODAY), JSON.stringify(sp)).toEqual(fallback);
    }
    expect(parsePeriod({ desde: 'x', hasta: '2026-03-05', periodo: '90' }, TODAY).preset).toBe('90');
  });

  it('periodo anterior: misma duración, justo antes', () => {
    expect(previousPeriod({ from: '2026-12-03', to: '2026-12-09' })).toEqual({ from: '2026-11-26', to: '2026-12-02' });
    expect(previousPeriod({ from: '2026-12-01', to: '2026-12-09' })).toEqual({ from: '2026-11-22', to: '2026-11-30' });
    expect(previousPeriod({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ from: '2026-10-02', to: '2026-10-31' });
    expect(previousPeriod({ from: TODAY, to: TODAY })).toEqual({ from: '2026-12-08', to: '2026-12-08' });
    expect(periodDays({ from: '2026-03-28', to: '2026-03-30' })).toBe(3);
  });

  it('URL y textos del periodo', () => {
    const base = '/panel/r1/estadisticas';
    expect(periodHref(base, { preset: '30', from: '2026-11-10', to: TODAY })).toBe(base);
    expect(periodHref(base, { preset: 'este-mes', from: '2026-12-01', to: TODAY })).toBe(`${base}?periodo=este-mes`);
    expect(periodHref(base, { preset: null, from: '2026-01-01', to: '2026-01-31' })).toBe(`${base}?desde=2026-01-01&hasta=2026-01-31`);
    expect(presetHref(base, '90')).toBe(`${base}?periodo=90`);
    expect(presetHref(base, '30')).toBe(base);
    expect(rangeText({ from: '2026-12-01', to: TODAY })).toBe('del 01/12/2026 al 09/12/2026');
    expect(rangeText({ from: TODAY, to: TODAY })).toBe('el 09/12/2026');
    expect(periodTitle({ preset: '7', from: '2026-12-03', to: TODAY })).toBe('Últimos 7 días');
    expect(periodTitle({ preset: null, from: '2026-01-01', to: '2026-01-31' })).toBe('Del 01/01/2026 al 31/01/2026');
  });
});
