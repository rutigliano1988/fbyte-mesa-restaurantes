import { describe, expect, it, vi } from 'vitest';
import { bookingError } from './errors';
import { parsePublicBookingDay, parsePublicReservation } from './rows';

const DAY = {
  timezone: 'Europe/Madrid',
  settings: { default_duration_min: 90, duration_rules: [], min_advance_min: 60, max_advance_days: 60, max_online_party: 8, cancel_limit_hours: 2, auto_confirm: true },
  services: [{ id: 's1', name: 'Cena', weekday: 5, start_minute: 1200, end_minute: 1410, last_booking_minute: null, slot_interval_min: 15 }],
  exceptions: [{ date_from: '2030-12-24', date_to: '2030-12-24', kind: 'closed', custom_services: [] }],
  zones: [{ id: 'z1', name: 'Terraza', position: 0 }],
  tables: [
    { id: 't1', zone_id: 'z1', name: 'T1', min_capacity: 1, max_capacity: 2, position: 0 },
    { id: 't2', zone_id: 'otra', name: 'T2', min_capacity: 1, max_capacity: 2, position: 1 },
  ],
  occupancy: [{ table_id: 't1', starts_at: '2030-06-14T19:00:00+00:00', ends_at: '2030-06-14T20:30:00+00:00' }],
  blocks: [{ table_id: null, starts_at: '2030-06-14T22:00:00+00:00', ends_at: '2030-06-15T01:00:00+00:00' }],
};

describe('día público', () => {
  it('pasa a objetos de la app; las mesas son online y activas; sin ids de reserva', () => {
    const d = parsePublicBookingDay(DAY);
    expect(d?.rules).toMatchObject({ minAdvanceMin: 60, maxOnlineParty: 8, autoConfirm: true });
    expect(d?.services[0]).toMatchObject({ weekday: 5, startMinute: 1200, lastBookingMinute: null, slotIntervalMin: 15 });
    expect(d?.tables).toEqual([
      { id: 't1', zoneId: 'z1', zoneName: 'Terraza', zonePosition: 0, name: 'T1', minCapacity: 1, maxCapacity: 2, onlineBookable: true, active: true, position: 0 },
    ]);
    expect(d?.occupancy).toEqual([{ reservationId: '', tableId: 't1', startMs: Date.parse('2030-06-14T19:00:00Z'), endMs: Date.parse('2030-06-14T20:30:00Z') }]);
    expect(d?.blocks[0]).toMatchObject({ tableId: null, reason: null });
  });

  it('null = sin reserva online; forma rara = error', () => {
    expect(parsePublicBookingDay(null)).toBeNull();
    expect(() => parsePublicBookingDay({ timezone: 'Europe/Madrid' })).toThrow();
  });
});

describe('reserva del enlace', () => {
  it('pasa a objetos de la app', () => {
    expect(
      parsePublicReservation({
        status: 'confirmed',
        starts_at: '2030-06-14T19:00:00+00:00',
        ends_at: '2030-06-14T20:30:00+00:00',
        party_size: 2,
        customer_name: 'Ana',
        notes: null,
        locale: 'en',
        zone_id: null,
        zone_name: null,
        change_until: '2030-06-14T17:00:00+00:00',
        can_change: true,
        online_enabled: true,
      }),
    ).toEqual({
      status: 'confirmed',
      startMs: Date.parse('2030-06-14T19:00:00Z'),
      endMs: Date.parse('2030-06-14T20:30:00Z'),
      partySize: 2,
      customerName: 'Ana',
      notes: null,
      locale: 'en',
      zoneId: null,
      zoneName: null,
      changeUntilMs: Date.parse('2030-06-14T17:00:00Z'),
      canChange: true,
      onlineEnabled: true,
    });
    expect(parsePublicReservation(null)).toBeNull();
  });
});

describe('errores de las funciones públicas', () => {
  it('códigos conocidos; lo demás, genérico y al log', () => {
    expect(bookingError('x', { message: 'SLOT_TAKEN' })).toBe('slotTaken');
    expect(bookingError('x', { message: 'SLOT_UNAVAILABLE' })).toBe('unavailable');
    expect(bookingError('x', { message: 'CHANGE_CLOSED' })).toBe('changeClosed');
    expect(bookingError('x', { message: 'BOOKING_CLOSED' })).toBe('bookingClosed');
    expect(bookingError('x', { message: 'NOT_FOUND' })).toBe('notFound');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(bookingError('booking.create', { message: 'INVALID_INPUT' })).toBe('generic');
    expect(log).toHaveBeenCalledWith('[booking.create]', 'INVALID_INPUT');
    log.mockRestore();
  });
});
