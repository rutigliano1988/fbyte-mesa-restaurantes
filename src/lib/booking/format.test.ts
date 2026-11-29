import { describe, expect, it } from 'vitest';
import { capitalize, formatIsoDate, formatLongDate, formatMonth, weekdayNames } from './format';

describe('fechas en el idioma del comensal', () => {
  const night = Date.parse('2030-06-14T22:30:00Z');

  it('con la zona del restaurante (las 00:30 de Madrid ya son sábado)', () => {
    expect(formatLongDate(night, 'es', 'Europe/Madrid')).toBe('sábado, 15 de junio de 2030');
    expect(formatLongDate(night, 'es', 'Atlantic/Canary')).toBe('viernes, 14 de junio de 2030');
    expect(formatLongDate(night, 'en', 'Europe/Madrid')).toMatch(/^Saturday,? 15 June 2030$/);
    expect(formatLongDate(night, 'de', 'Europe/Madrid', false)).toBe('Samstag, 15. Juni');
  });

  it('una fecha de servicio no cambia de día con la zona', () => {
    expect(formatIsoDate('2030-06-14', 'es')).toBe('viernes, 14 de junio de 2030');
    expect(capitalize(formatIsoDate('2030-06-14', 'ca', false))).toBe('Divendres, 14 de juny');
    expect(formatIsoDate('2030-06-14', 'fr', false)).toBe('vendredi 14 juin');
  });

  it('mes y días de la semana para el calendario, de lunes a domingo', () => {
    expect(formatMonth('2030-06', 'es')).toBe('junio de 2030');
    expect(formatMonth('2030-06', 'it')).toBe('giugno 2030');
    expect(weekdayNames('es', 'long')[0]).toBe('lunes');
    expect(weekdayNames('en', 'short')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });
});
