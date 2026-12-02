import { describe, expect, it } from 'vitest';
import { dateInZone, dateTimeInZone, isoDateInZone, plural } from './format';

describe('fechas de clientes en la zona del restaurante', () => {
  it('dd/mm/aaaa y hora local en Madrid y en Canarias', () => {
    const ms = Date.parse('2026-07-01T22:30:00Z');
    expect(dateInZone(ms, 'Europe/Madrid')).toBe('02/07/2026');
    expect(dateTimeInZone(ms, 'Europe/Madrid')).toBe('02/07/2026 00:30');
    expect(dateTimeInZone(ms, 'Atlantic/Canary')).toBe('01/07/2026 23:30');
    expect(isoDateInZone(ms, 'Europe/Madrid')).toBe('2026-07-02');
    expect(isoDateInZone(ms, 'Atlantic/Canary')).toBe('2026-07-01');
  });

  it('los días de cambio de hora', () => {
    expect(dateTimeInZone(Date.parse('2026-03-29T01:30:00Z'), 'Europe/Madrid')).toBe('29/03/2026 03:30');
    expect(dateTimeInZone(Date.parse('2026-10-25T00:30:00Z'), 'Europe/Madrid')).toBe('25/10/2026 02:30');
    expect(dateTimeInZone(Date.parse('2026-10-25T01:30:00Z'), 'Europe/Madrid')).toBe('25/10/2026 02:30');
    expect(dateTimeInZone(Date.parse('2026-10-25T02:30:00Z'), 'Atlantic/Canary')).toBe('25/10/2026 02:30');
  });

  it('singular y plural', () => {
    expect(plural(1, 'visita', 'visitas')).toBe('1 visita');
    expect(plural(0, 'visita', 'visitas')).toBe('0 visitas');
    expect(plural(12, 'cliente', 'clientes')).toBe('12 clientes');
  });
});
