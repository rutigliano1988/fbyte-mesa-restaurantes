import { describe, expect, it } from 'vitest';
import { partitionDay, pendingDays, pendingLinkLabel } from './pending';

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

describe('texto del enlace de otro día', () => {
  it('dice qué se cuenta, en singular y plural', () => {
    expect(pendingLinkLabel('2030-06-15', 2)).toBe('sábado 15 de junio: 2 pendientes');
    expect(pendingLinkLabel('2030-06-20', 1)).toBe('jueves 20 de junio: 1 pendiente');
  });
});

describe('partición del día', () => {
  const r = (id: string, status: string, tableIds: string[], startMs: number) => ({ id, status: status as never, tableIds, startMs });
  const items = [
    r('a', 'pending', [], 3),
    r('b', 'pending', ['t1'], 2),
    r('c', 'confirmed', [], 5),
    r('d', 'confirmed', ['t1'], 1),
    r('e', 'seated', ['t2'], 4),
    r('f', 'cancelled', [], 6),
  ];

  it('cada reserva activa sale exactamente una vez, las pendientes sin mesa solo arriba', () => {
    const { pending, unassigned, withTable } = partitionDay(items);
    expect(pending.map((x) => x.id)).toEqual(['b', 'a']);
    expect(unassigned.map((x) => x.id)).toEqual(['c']);
    expect(withTable.map((x) => x.id).sort()).toEqual(['d', 'e', 'f']);
    const active = items.filter((x) => x.status !== 'cancelled').map((x) => x.id).sort();
    const out = [...pending, ...unassigned, ...withTable].filter((x) => x.status !== 'cancelled').map((x) => x.id).sort();
    expect(out).toEqual(active);
  });
});
