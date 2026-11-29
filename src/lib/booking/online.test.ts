import { describe, expect, it } from 'vitest';
import type { BookingTable } from '@/lib/reservations/availability';
import { DEFAULT_BOOKING_SETTINGS } from '@/lib/reservations/settings';
import { bookingWindow, canChangeOnline, changeDeadline, isGroupRequest, nearestAlternatives, onlineSlots, openDates, type PublicBookingDay } from './online';

const table = (t: Partial<BookingTable> & Pick<BookingTable, 'id' | 'name'>): BookingTable => ({
  zoneId: 'sala',
  zoneName: 'Sala',
  zonePosition: 0,
  minCapacity: 1,
  maxCapacity: 2,
  onlineBookable: true,
  active: true,
  position: 0,
  ...t,
});

// Viernes 14/06/2030 en Madrid (UTC+2). Cena de 20:00 a 22:00, última reserva 21:00, cada 30 min.
const DATE = '2030-06-14';
const NOW = Date.parse('2030-06-14T10:00:00Z');
const at = (hhmm: string) => Date.parse(`${DATE}T${hhmm}:00+02:00`);

const day: PublicBookingDay = {
  timezone: 'Europe/Madrid',
  rules: { ...DEFAULT_BOOKING_SETTINGS, minAdvanceMin: 60, maxAdvanceDays: 30, maxOnlineParty: 6 },
  services: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    id: `s${weekday}`,
    name: 'Cena',
    weekday,
    startMinute: 1200,
    endMinute: 1320,
    lastBookingMinute: 1260,
    slotIntervalMin: 30,
  })),
  exceptions: [{ dateFrom: '2030-06-16', dateTo: '2030-06-16', kind: 'closed', customServices: [] }],
  zones: [
    { id: 'sala', name: 'Sala', position: 0 },
    { id: 'terraza', name: 'Terraza', position: 1 },
  ],
  tables: [table({ id: 'T1', name: 'T1' }), table({ id: 'T2', name: 'T2', minCapacity: 2, maxCapacity: 4, zoneId: 'terraza', zoneName: 'Terraza', zonePosition: 1 })],
  occupancy: [{ reservationId: '', tableId: 'T1', startMs: at('20:00'), endMs: at('21:30') }],
  blocks: [],
};

const labels = (groups: ReturnType<typeof onlineSlots>) => groups.flatMap((g) => g.slots.map((s) => `${s.label}${s.available ? '' : ' (ocupada)'}`));

describe('horas de la reserva online', () => {
  it('agrupadas por servicio, con hueco si queda una mesa online libre', () => {
    const groups = onlineSlots(day, DATE, 2, null, NOW);
    expect(groups.map((g) => g.serviceName)).toEqual(['Cena']);
    // A las 20:00 T1 está ocupada pero T2 (2–4) sirve.
    expect(labels(groups)).toEqual(['20:00', '20:30', '21:00']);
    expect(groups[0].slots[0]).toEqual({ minute: 1200, startMs: at('20:00'), label: '20:00', available: true });
  });

  it('solo mesas online: si la única libre no es online, no hay hueco', () => {
    const offline = { ...day, tables: [day.tables[0], { ...day.tables[1], onlineBookable: false }] };
    expect(labels(onlineSlots(offline, DATE, 2, null, NOW))).toEqual(['20:00 (ocupada)', '20:30 (ocupada)', '21:00 (ocupada)']);
  });

  it('con zona, solo las mesas de esa zona', () => {
    expect(labels(onlineSlots(day, DATE, 1, 'sala', NOW))).toEqual(['20:00 (ocupada)', '20:30 (ocupada)', '21:00 (ocupada)']);
    expect(labels(onlineSlots(day, DATE, 1, 'terraza', NOW))).toEqual(['20:00 (ocupada)', '20:30 (ocupada)', '21:00 (ocupada)']);
    expect(labels(onlineSlots(day, DATE, 2, 'terraza', NOW))).toEqual(['20:00', '20:30', '21:00']);
  });

  it('antelación mínima y máxima', () => {
    expect(labels(onlineSlots(day, DATE, 2, null, at('19:15')))).toEqual(['20:30', '21:00']);
    expect(onlineSlots(day, '2030-07-20', 2, null, NOW)).toEqual([]);
    expect(bookingWindow(NOW, day.rules)).toEqual({ notBeforeMs: NOW + 3_600_000, notAfterMs: NOW + 30 * 86_400_000 });
  });

  it('por encima del máximo online es una solicitud: todas las horas ofrecidas valen, aunque no quepan en ninguna mesa', () => {
    expect(isGroupRequest(6, day.rules)).toBe(false);
    expect(isGroupRequest(7, day.rules)).toBe(true);
    expect(labels(onlineSlots(day, DATE, 5, null, NOW))).toEqual(['20:00 (ocupada)', '20:30 (ocupada)', '21:00 (ocupada)']);
    expect(labels(onlineSlots(day, DATE, 12, null, NOW))).toEqual(['20:00', '20:30', '21:00']);
  });

  it('día cerrado: sin servicios', () => {
    expect(onlineSlots(day, '2030-06-16', 2, null, NOW)).toEqual([]);
  });
});

describe('horas alternativas', () => {
  const groups = [
    {
      serviceKey: '780',
      serviceName: 'Comida',
      slots: [
        { minute: 780, startMs: 780, label: '13:00', available: true },
        { minute: 810, startMs: 810, label: '13:30', available: false },
      ],
    },
    {
      serviceKey: '1200',
      serviceName: 'Cena',
      slots: [1200, 1230, 1260, 1290, 1320].map((m) => ({ minute: m, startMs: m, label: String(m), available: m !== 1260 })),
    },
  ];

  it('las más cercanas a la pedida, sin ella ni las ocupadas, en orden de hora', () => {
    expect(nearestAlternatives(groups, 1260).map((s) => s.minute)).toEqual([1200, 1230, 1290, 1320]);
    expect(nearestAlternatives(groups, 1260, 2).map((s) => s.minute)).toEqual([1230, 1290]);
    // A igual distancia, la de antes.
    expect(nearestAlternatives(groups, 1245, 1).map((s) => s.minute)).toEqual([1230]);
    expect(nearestAlternatives([], 1260)).toEqual([]);
  });
});

describe('días del calendario', () => {
  it('los que tienen alguna hora dentro de la antelación, sin los cerrados', () => {
    const dates = openDates(day, NOW);
    expect(dates[0]).toBe(DATE);
    expect(dates).not.toContain('2030-06-13');
    expect(dates).not.toContain('2030-06-16');
    expect(dates).toContain('2030-06-17');
    expect(dates.at(-1)).toBe('2030-07-13');
    // Pasada la última hora de hoy, hoy ya no se puede elegir.
    expect(openDates(day, at('20:30'))[0]).toBe('2030-06-15');
  });

  it('de madrugada se puede elegir la víspera si su cena pasa de medianoche', () => {
    const late = { ...day, rules: { ...day.rules, minAdvanceMin: 0 }, services: day.services.map((s) => ({ ...s, endMinute: 1620, lastBookingMinute: 1560 })) };
    // Sábado 15/06 a las 00:10: la cena del viernes admite reservas hasta la 02:00.
    expect(openDates(late, Date.parse('2030-06-14T22:10:00Z'))[0]).toBe('2030-06-14');
  });
});

describe('plazo para cambiar o cancelar', () => {
  const start = at('21:00');
  it('hasta el inicio menos el límite, y solo pendientes o confirmadas', () => {
    expect(changeDeadline(start, 2)).toBe(at('19:00'));
    expect(canChangeOnline('confirmed', start, 2, at('18:59'))).toBe(true);
    expect(canChangeOnline('pending', start, 2, at('18:59'))).toBe(true);
    expect(canChangeOnline('confirmed', start, 2, at('19:00'))).toBe(false);
    expect(canChangeOnline('cancelled_customer', start, 2, at('10:00'))).toBe(false);
    expect(canChangeOnline('confirmed', start, 0, at('20:59'))).toBe(true);
  });
});
