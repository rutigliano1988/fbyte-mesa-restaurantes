import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { as, asSuperuser, customersSetup, expectDbError, insertReservation, insertRestaurant, pool, tx, type ReservationStatus, type TestUser } from './helpers';

afterAll(() => pool.end());

// «Ahora» inyectado (p_now): 20/11/2026. Este mes = noviembre de 2026 en Madrid; el pasado, octubre.
const NOW = '2026-11-20T12:00:00Z';
const PLATFORM = 'select public.platform_stats($1::timestamptz) as s';

type Platform = {
  month: string;
  restaurants: { setup: number; active: number; disabled: number };
  this_month: number;
  last_month: number;
  by_source: { source: string; reservations: number }[];
  top: { id: string; name: string; reservations: number }[];
};

async function platform(c: pg.PoolClient, user: TestUser, now = NOW): Promise<Platform> {
  await as(c, user);
  const { rows } = await c.query(PLATFORM, [now]);
  await asSuperuser(c);
  return rows[0].s as Platform;
}

async function book(
  c: pg.PoolClient,
  restaurantId: string,
  startsAt: string,
  o: { status?: ReservationStatus; source?: 'online' | 'phone' | 'walk_in'; times?: number } = {},
): Promise<void> {
  for (let i = 0; i < (o.times ?? 1); i++) {
    await insertReservation(c, restaurantId, {
      startsAt,
      status: o.status ?? 'confirmed',
      source: o.source ?? 'phone',
      customerId: o.source === 'walk_in' ? null : undefined,
    });
  }
}

describe('platform_stats', () => {
  it('la ejecuta authenticated (la función mira que sea FByte); anon y service_role, no', () =>
    tx(async (c) => {
      for (const [role, ok] of [
        ['authenticated', true],
        ['anon', false],
        ['service_role', false],
      ] as const) {
        expect((await c.query("select has_function_privilege($1, 'public.platform_stats(timestamptz)', 'execute') as ok", [role])).rows[0].ok, role).toBe(ok);
      }
    }));

  it('solo FByte: el equipo de un restaurante recibe FORBIDDEN y anon, permission denied', () =>
    tx(async (c) => {
      const { admin, manager, fbyte } = await customersSetup(c);
      expect((await platform(c, fbyte)).month).toBe('2026-11-01');
      for (const user of [admin, manager]) {
        await as(c, user);
        await expectDbError(c, PLATFORM, [NOW], /FORBIDDEN/);
      }
      await as(c, null);
      await expectDbError(c, PLATFORM, [NOW], /permission denied/);
    }));

  it('restaurantes por estado y reservas efectivas de este mes y del pasado, por la fecha en Madrid', () =>
    tx(async (c) => {
      const { a, b, fbyte } = await customersSetup(c);
      await insertRestaurant(c, { name: 'Rest S', slug: 'rest-s', status: 'setup' });
      await insertRestaurant(c, { name: 'Rest D', slug: 'rest-d', status: 'disabled' });
      await book(c, a, '2026-10-31T23:30:00Z'); // 01/11 00:30 en Madrid: este mes
      await book(c, a, '2026-10-31T22:30:00Z'); // 31/10 23:30 en Madrid: el pasado
      await book(c, a, '2026-11-30T22:30:00Z', { source: 'online' }); // 30/11 23:30: este mes (aunque sea futura)
      await book(c, b, '2026-11-30T23:30:00Z'); // 01/12: fuera
      await book(c, b, '2026-09-30T21:30:00Z'); // 30/09 23:30: fuera
      await book(c, b, '2026-11-10T12:00:00Z', { source: 'walk_in', status: 'completed' });
      await book(c, b, '2026-11-10T12:00:00Z', { status: 'cancelled_customer' });
      await book(c, b, '2026-11-10T12:00:00Z', { status: 'pending' });
      await book(c, b, '2026-11-10T12:00:00Z', { status: 'no_show' });
      const s = await platform(c, fbyte);
      expect(s.restaurants).toEqual({ setup: 1, active: 2, disabled: 1 });
      expect(s.this_month).toBe(3);
      expect(s.last_month).toBe(1);
      expect(s.by_source).toEqual([
        { source: 'online', reservations: 1 },
        { source: 'phone', reservations: 1 },
        { source: 'walk_in', reservations: 1 },
      ]);
    }));

  it('los 5 restaurantes con más reservas del mes (empate: por nombre); sin reservas, la lista vacía', () =>
    tx(async (c) => {
      const { fbyte } = await customersSetup(c);
      expect((await platform(c, fbyte)).top).toEqual([]);
      const ids: Record<string, string> = {};
      for (const [name, times] of [
        ['Zeta', 3],
        ['Alfa', 3],
        ['Beta', 5],
        ['Gamma', 1],
        ['Delta', 2],
        ['Épsilon', 1],
        ['Eta', 1],
      ] as const) {
        ids[name] = await insertRestaurant(c, { name, slug: `r-${name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}` });
        await book(c, ids[name], '2026-11-10T12:00:00Z', { times });
      }
      expect((await platform(c, fbyte)).top).toEqual([
        { id: ids.Beta, name: 'Beta', reservations: 5 },
        { id: ids.Alfa, name: 'Alfa', reservations: 3 },
        { id: ids.Zeta, name: 'Zeta', reservations: 3 },
        { id: ids.Delta, name: 'Delta', reservations: 2 },
        { id: ids.Eta, name: 'Eta', reservations: 1 },
      ]);
    }));

  it('sin fecha (null) da INVALID_INPUT', () =>
    tx(async (c) => {
      const { fbyte } = await customersSetup(c);
      await as(c, fbyte);
      await expectDbError(c, PLATFORM, [null], /INVALID_INPUT/);
    }));

  it.each([
    {
      mes: 'octubre (el cambio de hora a CET es el 25/10)',
      now: '2026-10-15T12:00:00Z',
      month: '2026-10-01',
      first: '2026-09-30T22:30:00Z', // 01/10 00:30 en Madrid (CEST)
      last: '2026-10-31T22:30:00Z', // 31/10 23:30 en Madrid (CET)
      before: '2026-09-30T21:30:00Z', // 30/09 23:30: el mes anterior
      after: '2026-10-31T23:30:00Z', // 01/11 00:30: fuera
    },
    {
      mes: 'marzo (el cambio de hora a CEST es el 29/03)',
      now: '2026-03-15T12:00:00Z',
      month: '2026-03-01',
      first: '2026-02-28T23:30:00Z', // 01/03 00:30 en Madrid (CET)
      last: '2026-03-31T21:30:00Z', // 31/03 23:30 en Madrid (CEST)
      before: '2026-02-28T22:30:00Z', // 28/02 23:30: el mes anterior
      after: '2026-03-31T22:30:00Z', // 01/04 00:30: fuera
    },
  ])('mes con cambio de hora, $mes: las 00:30 del día 1 y las 23:30 del último día caen en su mes', ({ now, month, first, last, before, after }) =>
    tx(async (c) => {
      const { a, fbyte } = await customersSetup(c);
      await book(c, a, first);
      await book(c, a, last);
      await book(c, a, before);
      await book(c, a, after);
      const s = await platform(c, fbyte, now);
      expect(s.month).toBe(month);
      expect(s.this_month).toBe(2);
      expect(s.last_month).toBe(1);
    }));
});
