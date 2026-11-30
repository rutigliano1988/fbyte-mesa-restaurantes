import { describe, expect, it } from 'vitest';
import { pendingDays } from './pending';

describe('pendientes de otros días', () => {
  const config = {
    timezone: 'Europe/Madrid',
    // Sábado, cena hasta la 01:30.
    services: [{ name: 'Cena', weekday: 6, startMinute: 1200, endMinute: 1530, lastBookingMinute: null, slotIntervalMin: 15 }],
    exceptions: [],
  };

  it('agrupa por día de servicio (la madrugada de la cena cuenta para la víspera) y quita el día que se ve', () => {
    const starts = [
      Date.parse('2030-06-15T19:00:00Z'), // sábado 21:00
      Date.parse('2030-06-15T22:30:00Z'), // domingo 00:30, de la cena del sábado
      Date.parse('2030-06-20T19:00:00Z'),
      Date.parse('2030-06-14T19:00:00Z'),
    ];
    expect(pendingDays(starts, config, '2030-06-14')).toEqual([
      ['2030-06-15', 2],
      ['2030-06-20', 1],
    ]);
  });
});
