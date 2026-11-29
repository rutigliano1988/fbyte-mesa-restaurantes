import { describe, expect, it } from 'vitest';
import { addMonths, calendarKey, monthGrid, monthOf, moveDate } from './calendar';

describe('calendario', () => {
  it('meses: el de una fecha y sumar o restar', () => {
    expect(monthOf('2027-03-15')).toBe('2027-03');
    expect(addMonths('2027-12', 1)).toBe('2028-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('semanas de lunes a domingo con huecos', () => {
    // Marzo de 2027 empieza en lunes y tiene 31 días.
    const march = monthGrid('2027-03');
    expect(march).toHaveLength(5);
    expect(march[0][0]).toBe('2027-03-01');
    expect(march[4]).toEqual(['2027-03-29', '2027-03-30', '2027-03-31', null, null, null, null]);
    // Febrero de 2027 empieza en lunes y tiene 28 días: 4 semanas justas.
    expect(monthGrid('2027-02')).toHaveLength(4);
    // Diciembre de 2026 empieza en martes.
    expect(monthGrid('2026-12')[0].slice(0, 2)).toEqual([null, '2026-12-01']);
  });

  it('teclado: flechas, Inicio y Fin de la semana, meses con Re Pág y Av Pág, sin salirse de los límites', () => {
    const bounds = { min: '2026-11-28', max: '2027-01-27' };
    expect(moveDate('2026-12-10', 'ArrowRight', bounds)).toBe('2026-12-11');
    expect(moveDate('2026-12-10', 'ArrowLeft', bounds)).toBe('2026-12-09');
    expect(moveDate('2026-12-10', 'ArrowDown', bounds)).toBe('2026-12-17');
    expect(moveDate('2026-12-10', 'ArrowUp', bounds)).toBe('2026-12-03');
    // 10/12/2026 es jueves.
    expect(moveDate('2026-12-10', 'Home', bounds)).toBe('2026-12-07');
    expect(moveDate('2026-12-10', 'End', bounds)).toBe('2026-12-13');
    expect(moveDate('2026-12-31', 'PageDown', bounds)).toBe('2027-01-27');
    expect(moveDate('2027-01-15', 'PageUp', bounds)).toBe('2026-12-15');
    expect(moveDate('2026-11-29', 'ArrowUp', bounds)).toBe('2026-11-28');
  });

  it('teclas del calendario: solo las suyas y sin Alt, Ctrl ni Meta (esas son del navegador o del lector)', () => {
    const key = (k: string, mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) =>
      calendarKey({ key: k, altKey: false, ctrlKey: false, metaKey: false, ...mods });
    expect(key('ArrowLeft')).toBe('ArrowLeft');
    expect(key('PageDown')).toBe('PageDown');
    expect(key('Enter')).toBeNull();
    expect(key('ArrowLeft', { altKey: true })).toBeNull();
    expect(key('Home', { ctrlKey: true })).toBeNull();
    expect(key('ArrowRight', { metaKey: true })).toBeNull();
  });
});
