import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  customersSetup,
  expectDbError,
  insertMenu,
  insertReservation,
  insertService,
  insertTable,
  insertZone,
  pool,
  tx,
  type ReservationStatus,
  type TestUser,
} from './helpers';

afterAll(() => pool.end());

// Fechas fijas en el pasado con «ahora» inyectado (p_now): no caducan. 09/11/2026 es lunes (Madrid, UTC+1).
const NOW = '2026-11-20T12:00:00Z';
const STATS = 'select public.restaurant_stats($1, $2::date, $3::date, $4::timestamptz) as s';

type Day = { day: string; reservations: number; covers: number; cancelled: number; no_shows: number; online: number; phone: number; walk_in: number; menu_views: number };
type Stats = {
  timezone: string;
  today: string;
  from: string;
  to: string;
  previous_from: string;
  previous_to: string;
  capacity: number;
  totals: Record<string, unknown>;
  previous: Record<string, unknown>;
  by_day: Day[];
  by_weekday: { weekday: number; reservations: number; covers: number }[];
  by_service: { name: string; reservations: number; covers: number; open_services: number; occupancy: number | null }[];
  by_source: { source: string; reservations: number; covers: number }[];
  menus: { id: string; name: string; active: boolean; views: number }[];
  menu_views_since: string;
};

async function stats(c: pg.PoolClient, user: TestUser, restaurantId: string, from: string, to: string, now = NOW): Promise<Stats> {
  await as(c, user);
  const { rows } = await c.query(STATS, [restaurantId, from, to, now]);
  await asSuperuser(c);
  return rows[0].s as Stats;
}

async function wall(c: pg.PoolClient, local: string): Promise<string> {
  const { rows } = await c.query<{ at: Date }>("select ($1::timestamp at time zone 'Europe/Madrid') as at", [local]);
  return rows[0].at.toISOString();
}

async function book(
  c: pg.PoolClient,
  restaurantId: string,
  local: string,
  o: { status?: ReservationStatus; partySize?: number; source?: 'online' | 'phone' | 'walk_in' } = {},
): Promise<void> {
  await insertReservation(c, restaurantId, {
    startsAt: await wall(c, local),
    status: o.status ?? 'confirmed',
    partySize: o.partySize ?? 2,
    source: o.source ?? 'phone',
    customerId: o.source === 'walk_in' ? null : undefined,
  });
}

/** Restaurante A de customersSetup con comida (13:00–16:00) y cena (20:00–01:00) todos los días y 6 plazas. */
async function setup(c: pg.PoolClient) {
  const s = await customersSetup(c);
  for (let weekday = 1; weekday <= 7; weekday++) {
    await insertService(c, s.a, { weekday, name: 'Comida', start: 780, end: 960 });
    await insertService(c, s.a, { weekday, name: 'Cena', start: 1200, end: 1500 });
  }
  const zone = await insertZone(c, s.a);
  await insertTable(c, s.a, zone, { name: 'T1', min: 1, max: 4 });
  await insertTable(c, s.a, zone, { name: 'T2', min: 1, max: 2 });
  await insertTable(c, s.a, zone, { name: 'T3', min: 1, max: 8, active: false });
  return s;
}

describe('restaurant_stats: permisos', () => {
  it('la ejecuta authenticated (la función mira el rol); anon y service_role, no', () =>
    tx(async (c) => {
      const fn = 'public.restaurant_stats(uuid, date, date, timestamptz)';
      for (const [role, ok] of [
        ['authenticated', true],
        ['anon', false],
        ['service_role', false],
      ] as const) {
        expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, role).toBe(ok);
      }
    }));

  it('Administrador, Encargado y FByte sí; Sala, otro restaurante y anon, no', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await setup(c);
      for (const user of [admin, manager, fbyte]) expect((await stats(c, user, a, '2026-11-09', '2026-11-15')).from, user.email).toBe('2026-11-09');
      for (const user of [staff, otherAdmin]) {
        await as(c, user);
        await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /FORBIDDEN/);
      }
      await as(c, null);
      await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /permission denied/);
      await asServiceRole(c);
      await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /permission denied/);
    }));

  it('restaurante desactivado: su equipo ya no puede; FByte, sí', () =>
    tx(async (c) => {
      const { a, admin, fbyte } = await setup(c);
      await c.query("update public.restaurants set status = 'disabled' where id = $1", [a]);
      await as(c, admin);
      await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /FORBIDDEN/);
      expect((await stats(c, fbyte, a, '2026-11-09', '2026-11-15')).to).toBe('2026-11-15');
    }));

  it('fechas: desde ≤ hasta y como mucho 366 días (hasta incluido); si no, INVALID_INPUT', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      expect((await stats(c, admin, a, '2026-01-01', '2026-12-31')).by_day).toHaveLength(365);
      expect((await stats(c, admin, a, '2024-01-01', '2024-12-31')).by_day).toHaveLength(366);
      expect((await stats(c, admin, a, '2026-11-09', '2026-11-09')).by_day).toHaveLength(1);
      await as(c, admin);
      await expectDbError(c, STATS, [a, '2026-11-10', '2026-11-09', NOW], /INVALID_INPUT/);
      await expectDbError(c, STATS, [a, '2025-01-01', '2026-01-02', NOW], /INVALID_INPUT/);
      await expectDbError(c, STATS, [a, null, '2026-11-09', NOW], /INVALID_INPUT/);
    }));
});

describe('restaurant_stats: datos', () => {
  it('periodo anterior de la misma duración, inmediatamente antes; la cena de la víspera que pasa de medianoche, en su día', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await book(c, a, '2026-11-02 14:00', { partySize: 4 }); // anterior
      await book(c, a, '2026-11-09 00:30', { partySize: 3 }); // cena del 08/11: anterior
      await book(c, a, '2026-11-09 14:00', { partySize: 2 }); // actual
      await book(c, a, '2026-11-16 00:30', { partySize: 5 }); // cena del 15/11: actual
      await book(c, a, '2026-11-16 14:00', { partySize: 6 }); // fuera de los dos periodos
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-15');
      expect(s).toMatchObject({
        timezone: 'Europe/Madrid',
        today: '2026-11-20',
        from: '2026-11-09',
        to: '2026-11-15',
        previous_from: '2026-11-02',
        previous_to: '2026-11-08',
        capacity: 6,
      });
      expect(s.totals).toMatchObject({ reservations: 2, covers: 7, open_services: 14 });
      expect(s.previous).toMatchObject({ reservations: 2, covers: 7, open_services: 14 });
      expect(s.totals.occupancy).toBe(0.0833);
    }));

  it('comensales por día (con canceladas, no-shows, origen y visitas a la carta), por día de la semana, por origen y periodo sin datos', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      const carta = await insertMenu(c, a, { name: 'Carta' });
      await book(c, a, '2026-11-09 14:00', { partySize: 2, source: 'online' });
      await book(c, a, '2026-11-09 21:00', { partySize: 3, source: 'walk_in', status: 'seated' });
      await book(c, a, '2026-11-09 21:00', { partySize: 9, status: 'cancelled_restaurant' });
      await book(c, a, '2026-11-10 21:00', { partySize: 4, status: 'no_show' });
      await book(c, a, '2026-11-10 21:00', { partySize: 5, status: 'completed' });
      await c.query("insert into public.menu_views (restaurant_id, menu_id, day, views) values ($1, $2, '2026-11-10', 7)", [a, carta]);
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-11');
      expect(s.by_day).toEqual([
        { day: '2026-11-09', reservations: 2, covers: 5, cancelled: 1, no_shows: 0, online: 1, phone: 0, walk_in: 1, menu_views: 0 },
        { day: '2026-11-10', reservations: 1, covers: 5, cancelled: 0, no_shows: 1, online: 0, phone: 1, walk_in: 0, menu_views: 7 },
        { day: '2026-11-11', reservations: 0, covers: 0, cancelled: 0, no_shows: 0, online: 0, phone: 0, walk_in: 0, menu_views: 0 },
      ]);
      expect(s.by_weekday).toEqual([
        { weekday: 1, reservations: 2, covers: 5 },
        { weekday: 2, reservations: 1, covers: 5 },
        { weekday: 3, reservations: 0, covers: 0 },
        { weekday: 4, reservations: 0, covers: 0 },
        { weekday: 5, reservations: 0, covers: 0 },
        { weekday: 6, reservations: 0, covers: 0 },
        { weekday: 7, reservations: 0, covers: 0 },
      ]);
      expect(s.by_source).toEqual([
        { source: 'online', reservations: 1, covers: 2 },
        { source: 'phone', reservations: 1, covers: 5 },
        { source: 'walk_in', reservations: 1, covers: 3 },
      ]);
      const empty = await stats(c, admin, a, '2026-10-01', '2026-10-02');
      expect(empty.by_day.map((d) => d.covers)).toEqual([0, 0]);
      expect(empty.by_service.map((x) => [x.name, x.covers, x.open_services, x.occupancy])).toEqual([
        ['Comida', 0, 2, 0],
        ['Cena', 0, 2, 0],
      ]);
      expect(empty.totals).toMatchObject({ reservations: 0, covers: 0, cancellation_rate: null, no_show_rate: null, avg_lead_minutes: null });
    }));

  it('todos los estados por día: cancelled_customer cuenta en canceladas; pending y rejected, en ninguna columna', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await book(c, a, '2026-11-09 14:00', { partySize: 2 });
      await book(c, a, '2026-11-09 14:00', { partySize: 3, status: 'cancelled_customer' });
      await book(c, a, '2026-11-09 14:00', { partySize: 4, status: 'pending' });
      await book(c, a, '2026-11-09 14:00', { partySize: 5, status: 'rejected' });
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-09');
      expect(s.by_day).toEqual([
        { day: '2026-11-09', reservations: 1, covers: 2, cancelled: 1, no_shows: 0, online: 0, phone: 1, walk_in: 0, menu_views: 0 },
      ]);
    }));

  it('la zona horaria de la sesión no cambia los días del periodo ni los servicios abiertos', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await book(c, a, '2026-09-06 14:00', { partySize: 4 });
      await c.query("set local timezone = 'America/Santiago'");
      const s = await stats(c, admin, a, '2026-09-05', '2026-09-08');
      expect(s.by_day.map((d) => d.day)).toEqual(['2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08']);
      expect(s.by_day[1]).toMatchObject({ reservations: 1, covers: 4 });
      expect(s.totals).toMatchObject({ reservations: 1, covers: 4, open_services: 8 });
      expect(s.by_service.map((x) => [x.name, x.open_services])).toEqual([
        ['Comida', 4],
        ['Cena', 4],
      ]);
    }));

  it('por servicio: reservas, comensales, servicios abiertos hasta hoy y ocupación (también por encima del 100 %)', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await book(c, a, '2026-11-19 13:00', { partySize: 4 });
      await book(c, a, '2026-11-19 15:00', { partySize: 4 });
      await book(c, a, '2026-11-21 21:00', { partySize: 6 }); // mañana: cuenta como reserva, no en la ocupación
      await book(c, a, '2026-11-19 18:00', { partySize: 2 }); // fuera de horario
      const s = await stats(c, admin, a, '2026-11-19', '2026-11-21');
      expect(s.by_service).toEqual([
        { name: 'Comida', reservations: 2, covers: 8, open_services: 2, occupancy: 0.6667 },
        { name: 'Cena', reservations: 1, covers: 6, open_services: 2, occupancy: 0 },
      ]);
      expect(s.totals).toMatchObject({ reservations: 4, covers: 16, outside: { reservations: 1, covers: 2 } });
      const one = await stats(c, admin, a, '2026-11-19', '2026-11-19');
      expect(one.by_service[0]).toEqual({ name: 'Comida', reservations: 2, covers: 8, open_services: 1, occupancy: 1.3333 });
    }));

  it('sin mesas activas: capacidad 0 y ocupación nula, sin error', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await c.query('update public.tables set active = false where restaurant_id = $1', [a]);
      await book(c, a, '2026-11-09 14:00', { partySize: 4 });
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-10');
      expect(s.capacity).toBe(0);
      expect(s.totals).toMatchObject({ reservations: 1, covers: 4, open_services: 4, occupancy: null });
      expect(s.by_service.map((x) => [x.name, x.covers, x.open_services, x.occupancy])).toEqual([
        ['Comida', 4, 2, null],
        ['Cena', 0, 2, null],
      ]);
    }));

  it('visitas por carta en el periodo, de más a menos; las inactivas solo si tienen visitas; y desde cuándo se cuentan', () =>
    tx(async (c) => {
      const { a, b, admin } = await setup(c);
      const carta = await insertMenu(c, a, { name: 'Carta', position: 0 });
      const vinos = await insertMenu(c, a, { name: 'Vinos', position: 1 });
      const postres = await insertMenu(c, a, { name: 'Postres', position: 2 });
      const vieja = await insertMenu(c, a, { name: 'Vieja', active: false });
      await insertMenu(c, a, { name: 'Oculta', active: false });
      const ajena = await insertMenu(c, b, { name: 'Ajena' });
      const views = 'insert into public.menu_views (restaurant_id, menu_id, day, views) values ($1, $2, $3, $4)';
      await c.query(views, [a, carta, '2026-11-09', 3]);
      await c.query(views, [a, carta, '2026-11-10', 2]);
      await c.query(views, [a, vinos, '2026-11-10', 9]);
      await c.query(views, [a, vinos, '2026-11-01', 50]); // fuera del periodo
      await c.query(views, [a, vieja, '2026-11-09', 1]);
      await c.query(views, [b, ajena, '2026-11-09', 99]);
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-15');
      expect(s.menus).toEqual([
        { id: vinos, name: 'Vinos', active: true, views: 9 },
        { id: carta, name: 'Carta', active: true, views: 5 },
        { id: vieja, name: 'Vieja', active: false, views: 1 },
        { id: postres, name: 'Postres', active: true, views: 0 },
      ]);
      expect(s.by_day.reduce((n, d) => n + d.menu_views, 0)).toBe(15);
      expect(s.menu_views_since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }));
});
