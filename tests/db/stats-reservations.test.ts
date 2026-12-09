import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  asSuperuser,
  insertException,
  insertReservation,
  insertService,
  pool,
  setCreatedAt,
  statsRestaurant,
  tx,
  type ReservationStatus,
} from './helpers';

afterAll(() => pool.end());

// Fechas fijas en el pasado: las funciones reciben el «hoy» (p_today), así que no caducan.
// 09/11/2026 es lunes; en noviembre, Madrid va a UTC+1 y Canarias a UTC+0.

/** Instante de una hora de pared en la zona del restaurante ('2026-11-09 14:00'). */
async function wall(c: pg.PoolClient, local: string, timeZone = 'Europe/Madrid'): Promise<string> {
  const { rows } = await c.query<{ at: Date }>('select ($1::timestamp at time zone $2) as at', [local, timeZone]);
  return rows[0].at.toISOString();
}

/** Comida 13:00–16:00 y cena 20:00–01:00 todos los días. */
async function lunchAndDinner(c: pg.PoolClient, restaurantId: string): Promise<void> {
  for (let weekday = 1; weekday <= 7; weekday++) {
    await insertService(c, restaurantId, { weekday, name: 'Comida', start: 780, end: 960 });
    await insertService(c, restaurantId, { weekday, name: 'Cena', start: 1200, end: 1500 });
  }
}

type Placed = { day: string; service_name: string | null; status: string; party_size: number };

async function placed(c: pg.PoolClient, restaurantId: string, from: string, to: string): Promise<Placed[]> {
  await asSuperuser(c);
  const { rows } = await c.query<Placed>(
    `select day::text as day, service_name, status::text as status, party_size
       from public.stats_reservations($1, $2::date, $3::date) order by day, service_start nulls last, party_size`,
    [restaurantId, from, to],
  );
  return rows;
}

type Summary = {
  reservations: number;
  covers: number;
  cancelled: number;
  no_shows: number;
  pending: number;
  cancellation_rate: number | null;
  no_show_rate: number | null;
  avg_lead_minutes: number | null;
  outside: { reservations: number; covers: number };
  open_services: number;
  occupancy: number | null;
};

async function summary(c: pg.PoolClient, restaurantId: string, from: string, to: string, today = to, capacity = 6): Promise<Summary> {
  await asSuperuser(c);
  const { rows } = await c.query('select public.stats_summary($1, $2::date, $3::date, $4::date, $5) as s', [
    restaurantId,
    from,
    to,
    today,
    capacity,
  ]);
  return rows[0].s as Summary;
}

async function book(
  c: pg.PoolClient,
  restaurantId: string,
  startsAt: string,
  o: { status?: ReservationStatus; partySize?: number; source?: 'online' | 'phone' | 'walk_in' } = {},
): Promise<string> {
  return insertReservation(c, restaurantId, {
    startsAt,
    status: o.status ?? 'confirmed',
    partySize: o.partySize ?? 2,
    source: o.source ?? 'phone',
    customerId: o.source === 'walk_in' ? null : undefined,
  });
}

describe('stats_reservations: día de servicio y servicio de cada reserva', () => {
  it('la madrugada de una cena que pasa de medianoche es de la víspera; lo que no cae en un servicio, «Fuera de horario» en su día', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      await book(c, a, await wall(c, '2026-11-09 00:30'), { partySize: 1 }); // cena del domingo 08/11
      await book(c, a, await wall(c, '2026-11-09 14:00'), { partySize: 2 }); // comida del lunes
      await book(c, a, await wall(c, '2026-11-09 17:00'), { partySize: 3 }); // fuera de horario
      await book(c, a, await wall(c, '2026-11-10 00:30'), { partySize: 4 }); // cena del lunes
      await book(c, a, await wall(c, '2026-11-10 02:00'), { partySize: 5 }); // fuera de horario del martes
      expect(await placed(c, a, '2026-11-09', '2026-11-09')).toEqual([
        { day: '2026-11-09', service_name: 'Comida', status: 'confirmed', party_size: 2 },
        { day: '2026-11-09', service_name: 'Cena', status: 'confirmed', party_size: 4 },
        { day: '2026-11-09', service_name: null, status: 'confirmed', party_size: 3 },
      ]);
      expect(await placed(c, a, '2026-11-08', '2026-11-10')).toEqual([
        { day: '2026-11-08', service_name: 'Cena', status: 'confirmed', party_size: 1 },
        { day: '2026-11-09', service_name: 'Comida', status: 'confirmed', party_size: 2 },
        { day: '2026-11-09', service_name: 'Cena', status: 'confirmed', party_size: 4 },
        { day: '2026-11-09', service_name: null, status: 'confirmed', party_size: 3 },
        { day: '2026-11-10', service_name: null, status: 'confirmed', party_size: 5 },
      ]);
    }));

  it('cambio de hora: la madrugada de la cena sigue siendo de la víspera en octubre (la hora repetida) y en marzo', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      for (let weekday = 1; weekday <= 7; weekday++) await insertService(c, a, { weekday, name: 'Cena', start: 1200, end: 1590 });
      // 25/10/2026: a las 03:00 (01:00 UTC) vuelven a ser las 02:00. Las 02:15 existen dos veces.
      await book(c, a, '2026-10-24T23:30:00Z', { partySize: 1 }); // 01:30 (verano) → cena del sábado 24
      await book(c, a, '2026-10-25T00:15:00Z', { partySize: 2 }); // 02:15 (verano) → cena del sábado 24
      await book(c, a, '2026-10-25T01:15:00Z', { partySize: 3 }); // 02:15 (invierno) → cena del sábado 24
      await book(c, a, '2026-10-25T22:30:00Z', { partySize: 4 }); // 23:30 del domingo 25 → cena del domingo
      // 29/03/2026: a las 02:00 (01:00 UTC) pasan a ser las 03:00.
      await book(c, a, '2026-03-29T00:30:00Z', { partySize: 5 }); // 01:30 (invierno) → cena del sábado 28
      await book(c, a, '2026-03-29T01:45:00Z', { partySize: 6 }); // 03:45 (verano) → fuera de horario del domingo 29
      expect(await placed(c, a, '2026-10-24', '2026-10-25')).toEqual([
        { day: '2026-10-24', service_name: 'Cena', status: 'confirmed', party_size: 1 },
        { day: '2026-10-24', service_name: 'Cena', status: 'confirmed', party_size: 2 },
        { day: '2026-10-24', service_name: 'Cena', status: 'confirmed', party_size: 3 },
        { day: '2026-10-25', service_name: 'Cena', status: 'confirmed', party_size: 4 },
      ]);
      expect(await placed(c, a, '2026-03-28', '2026-03-29')).toEqual([
        { day: '2026-03-28', service_name: 'Cena', status: 'confirmed', party_size: 5 },
        { day: '2026-03-29', service_name: null, status: 'confirmed', party_size: 6 },
      ]);
    }));

  it('Canarias: la misma reserva es de la cena en Canarias y de madrugada (fuera de horario) en Madrid', () =>
    tx(async (c) => {
      const madrid = await statsRestaurant(c, 'rest-m');
      const canary = await statsRestaurant(c, 'rest-c', { timezone: 'Atlantic/Canary' });
      for (const r of [madrid, canary]) {
        for (let weekday = 1; weekday <= 7; weekday++) await insertService(c, r, { weekday, name: 'Cena', start: 1200, end: 1470 });
        await book(c, r, '2026-11-09T23:45:00Z');
      }
      expect(await placed(c, canary, '2026-11-09', '2026-11-10')).toEqual([
        { day: '2026-11-09', service_name: 'Cena', status: 'confirmed', party_size: 2 },
      ]);
      expect(await placed(c, madrid, '2026-11-09', '2026-11-10')).toEqual([
        { day: '2026-11-10', service_name: null, status: 'confirmed', party_size: 2 },
      ]);
    }));

  it('excepciones: un día cerrado no tiene servicios (sus reservas, fuera de horario); un horario especial usa los suyos', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      await insertException(c, a, { from: '2026-11-09', kind: 'closed' });
      await insertException(c, a, { from: '2026-11-10', kind: 'custom', services: [{ name: 'Especial', start_minute: 1140, end_minute: 1380 }] });
      await book(c, a, await wall(c, '2026-11-09 14:00'));
      await book(c, a, await wall(c, '2026-11-10 14:00'), { partySize: 3 });
      await book(c, a, await wall(c, '2026-11-10 21:00'), { partySize: 4 });
      expect(await placed(c, a, '2026-11-09', '2026-11-10')).toEqual([
        { day: '2026-11-09', service_name: null, status: 'confirmed', party_size: 2 },
        { day: '2026-11-10', service_name: 'Especial', status: 'confirmed', party_size: 4 },
        { day: '2026-11-10', service_name: null, status: 'confirmed', party_size: 3 },
      ]);
      const s = await summary(c, a, '2026-11-09', '2026-11-10');
      expect(s.open_services).toBe(1);
      expect(s.occupancy).toBe(0.6667);
      expect(s.outside).toEqual({ reservations: 2, covers: 5 });
    }));

  it('otro restaurante no se mezcla', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      const b = await statsRestaurant(c, 'rest-b');
      await lunchAndDinner(c, a);
      await lunchAndDinner(c, b);
      await book(c, b, await wall(c, '2026-11-09 14:00'), { partySize: 7 });
      expect(await placed(c, a, '2026-11-09', '2026-11-09')).toEqual([]);
      expect((await summary(c, a, '2026-11-09', '2026-11-09')).covers).toBe(0);
    }));
});

describe('stats_summary: cifras principales de un periodo', () => {
  it('cada estado en cada cifra: efectivas (confirmada, en mesa, finalizada), canceladas, no-shows y pendientes; rechazadas en ninguna', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      const at = await wall(c, '2026-11-09 14:00');
      const sizes: [ReservationStatus, number][] = [
        ['pending', 1],
        ['confirmed', 2],
        ['seated', 3],
        ['completed', 4],
        ['cancelled_customer', 5],
        ['cancelled_restaurant', 6],
        ['rejected', 7],
        ['no_show', 8],
      ];
      for (const [status, partySize] of sizes) await book(c, a, at, { status, partySize });
      const s = await summary(c, a, '2026-11-09', '2026-11-09');
      expect(s).toMatchObject({ reservations: 3, covers: 9, cancelled: 2, no_shows: 1, pending: 1 });
      // Cancelación: 2 / (3 efectivas + 2 canceladas + 1 no-show). No-show: 1 / (3 efectivas + 1 no-show).
      expect(s.cancellation_rate).toBe(0.3333);
      expect(s.no_show_rate).toBe(0.25);
      // Ocupación: 9 comensales en 2 servicios abiertos de 6 plazas.
      expect(s.open_services).toBe(2);
      expect(s.occupancy).toBe(0.75);
    }));

  it('antelación media: solo las efectivas que no son walk-in, en minutos y nunca negativa', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      const at = await wall(c, '2026-11-09 14:00');
      const twoDays = await book(c, a, at, { source: 'online' });
      const oneDay = await book(c, a, at, { source: 'phone', status: 'completed' });
      const late = await book(c, a, at, { source: 'phone', status: 'seated' });
      const walkIn = await book(c, a, at, { source: 'walk_in', status: 'seated' });
      const cancelled = await book(c, a, at, { status: 'cancelled_customer' });
      await setCreatedAt(c, twoDays, '2026-11-07T13:00:00Z');
      await setCreatedAt(c, oneDay, '2026-11-08T13:00:00Z');
      await setCreatedAt(c, late, '2026-11-09T14:00:00Z'); // apuntada una hora después de empezar
      await setCreatedAt(c, walkIn, '2026-10-01T00:00:00Z');
      await setCreatedAt(c, cancelled, '2026-01-01T00:00:00Z');
      // (2880 + 1440 + 0) / 3
      expect((await summary(c, a, '2026-11-09', '2026-11-09')).avg_lead_minutes).toBe(1440);
    }));

  it('ocupación: puede pasar del 100 % (una mesa usada dos veces) y solo cuenta servicios hasta hoy', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      await book(c, a, await wall(c, '2026-11-09 13:00'), { partySize: 4 });
      await book(c, a, await wall(c, '2026-11-09 15:00'), { partySize: 4 });
      await book(c, a, await wall(c, '2026-11-09 21:00'), { partySize: 8 });
      await book(c, a, await wall(c, '2026-11-10 21:00'), { partySize: 6 });
      // Hasta el lunes: 16 comensales en 2 servicios de 6 plazas.
      expect((await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-09')).occupancy).toBe(1.3333);
      // Las del martes (futuro) cuentan como reservas, pero no en la ocupación.
      expect(await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-09')).toMatchObject({ reservations: 4, covers: 22, open_services: 2 });
      // Con el martes ya pasado: 22 comensales en 4 servicios.
      expect((await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-10')).occupancy).toBe(0.9167);
      // Periodo entero en el futuro: sin servicios abiertos, sin ocupación.
      expect((await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-08')).occupancy).toBeNull();
    }));

  it('sin mesas activas o sin servicios, la ocupación no se puede calcular (null)', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await book(c, a, await wall(c, '2026-11-09 14:00'));
      expect(await summary(c, a, '2026-11-09', '2026-11-09')).toMatchObject({ open_services: 0, occupancy: null });
      await lunchAndDinner(c, a);
      expect((await summary(c, a, '2026-11-09', '2026-11-09', '2026-11-09', 0)).occupancy).toBeNull();
    }));

  it('periodo sin datos: ceros y, donde no hay base, null', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      expect(await summary(c, a, '2026-11-09', '2026-11-15')).toEqual({
        reservations: 0,
        covers: 0,
        cancelled: 0,
        no_shows: 0,
        pending: 0,
        cancellation_rate: null,
        no_show_rate: null,
        avg_lead_minutes: null,
        outside: { reservations: 0, covers: 0 },
        open_services: 14,
        occupancy: 0,
      });
    }));
});
