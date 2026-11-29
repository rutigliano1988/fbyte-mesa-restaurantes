import { afterAll, beforeAll, expect, it } from 'vitest';
import type pg from 'pg';
import { fakeTokenHash, pool } from './helpers';

// Aquí los datos se confirman de verdad (commit): cada conexión solo ve lo que la otra ya ha confirmado.
// Al acabar se borra el restaurante (en cascada).
const CREATE = "select public.create_public_reservation('concurrencia-4b', $1, $2, 2, $3, null, $4, $5, $6, null, 'es', false) as r";
let restaurantId = '';
let startsAt = '';

beforeAll(async () => {
  const c = await pool.connect();
  try {
    restaurantId = (await c.query("insert into public.restaurants (name, slug, status) values ('Concurrencia 4B', 'concurrencia-4b', 'active') returning id")).rows[0].id;
    await c.query(
      `update public.restaurants set address_line = 'Calle Mayor 1', postal_code = '28013', city = 'Madrid', phone = '910000000',
              contact_email = 'hola@concurrencia.es', legal_name = 'Taberna Pepe SL', tax_id = 'B12345674' where id = $1`,
      [restaurantId],
    );
    for (let weekday = 1; weekday <= 7; weekday++) {
      await c.query("insert into public.services (restaurant_id, name, weekday, start_minute, end_minute) values ($1, 'Cena', $2, 1200, 1410)", [restaurantId, weekday]);
    }
    await c.query('insert into public.booking_settings (restaurant_id, min_advance_min) values ($1, 0)', [restaurantId]);
    const zone = (await c.query("insert into public.zones (restaurant_id, name) values ($1, 'Sala') returning id", [restaurantId])).rows[0].id;
    // La última mesa online: la otra no se reserva online.
    await c.query("insert into public.tables (restaurant_id, zone_id, name, max_capacity) values ($1, $2, 'T1', 2)", [restaurantId, zone]);
    await c.query("insert into public.tables (restaurant_id, zone_id, name, max_capacity, online_bookable) values ($1, $2, 'T2', 4, false)", [restaurantId, zone]);
    startsAt = (
      await c.query("select (((now() at time zone 'Europe/Madrid')::date + 3)::timestamp + interval '21 hours') at time zone 'Europe/Madrid' as t")
    ).rows[0].t.toISOString();
  } finally {
    c.release();
  }
});

afterAll(async () => {
  await pool.query('delete from public.restaurants where id = $1', [restaurantId]);
  await pool.end();
});

/** Una conexión con su transacción abierta, como la app con la clave de servicio. */
async function session(): Promise<pg.PoolClient> {
  const c = await pool.connect();
  await c.query('begin');
  await c.query('set local role service_role');
  return c;
}

async function close(...clients: pg.PoolClient[]) {
  for (const c of clients) {
    await c.query('rollback').catch(() => undefined);
    c.release();
  }
}

it('dos altas online a la vez en la última mesa online: la segunda espera al bloqueo y da SLOT_TAKEN', async () => {
  const one = await session();
  const two = await session();
  const twoPid = (await two.query('select pg_backend_pid() as pid')).rows[0].pid as number;
  try {
    const first = (await one.query(CREATE, [crypto.randomUUID(), fakeTokenHash(1), startsAt, 'Primera', 'primera@example.com', '+34600000001'])).rows[0].r;
    let settled = false;
    const second = two
      .query(CREATE, [crypto.randomUUID(), fakeTokenHash(2), startsAt, 'Segunda', 'segunda@example.com', '+34600000002'])
      .then(
        () => ({ ok: true as const }),
        (e: Error) => ({ ok: false as const, message: e.message }),
      )
      .finally(() => {
        settled = true;
      });
    // Espera (hasta 5 s) a que la segunda sesión esté bloqueada en un advisory lock, no en otro bloqueo.
    let waitingOnAdvisory = false;
    for (let i = 0; i < 100 && !waitingOnAdvisory && !settled; i++) {
      const { rows } = await pool.query("select 1 from pg_locks where pid = $1 and locktype = 'advisory' and not granted", [twoPid]);
      waitingOnAdvisory = rows.length > 0;
      if (!waitingOnAdvisory) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const waited = !settled;
    await one.query('commit');
    const result = await second;
    await two.query(result.ok ? 'commit' : 'rollback');
    expect(first.status).toBe('confirmed');
    expect(waited).toBe(true);
    expect(waitingOnAdvisory).toBe(true);
    expect(result).toEqual({ ok: false, message: 'SLOT_TAKEN' });
  } finally {
    await close(one, two);
  }
  const { rows } = await pool.query('select count(*)::int as n from public.reservations where restaurant_id = $1', [restaurantId]);
  expect(rows[0].n).toBe(1);
});
