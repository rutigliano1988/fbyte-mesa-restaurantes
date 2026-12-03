import { afterAll, beforeAll, expect, it } from 'vitest';
import type pg from 'pg';
import { pool } from './helpers';

// Aquí los datos se confirman de verdad (commit): cada conexión solo ve lo que la otra ya ha confirmado.
// Al acabar se borra el restaurante (en cascada) y el usuario.
let restaurantId = '';
let adminId = '';

beforeAll(async () => {
  const c = await pool.connect();
  try {
    restaurantId = (await c.query("insert into public.restaurants (name, slug) values ('Anonimizar', 'anonimizar-carrera') returning id")).rows[0].id;
    adminId = (await c.query("insert into auth.users (email) values ('anonimizar@example.com') returning id")).rows[0].id;
    await c.query("insert into public.restaurant_members (restaurant_id, user_id, role) values ($1, $2, 'admin')", [restaurantId, adminId]);
  } finally {
    c.release();
  }
});

afterAll(async () => {
  await pool.query('delete from public.restaurants where id = $1', [restaurantId]);
  await pool.query('delete from auth.users where id = $1', [adminId]);
  await pool.end();
});

async function begin(): Promise<pg.PoolClient> {
  const c = await pool.connect();
  await c.query('begin');
  return c;
}

async function close(...clients: pg.PoolClient[]) {
  for (const c of clients) {
    await c.query('rollback').catch(() => undefined);
    c.release();
  }
}

async function insertCustomer(name: string, phone: string | null, email: string | null, id?: string): Promise<string> {
  const { rows } = await pool.query(
    'insert into public.customers (id, restaurant_id, name, phone, email) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5) returning id',
    [id ?? null, restaurantId, name, phone, email],
  );
  return rows[0].id;
}

async function customer(id: string) {
  return (await pool.query('select name, phone, email, marketing_opt_in, anonymized_at from public.customers where id = $1', [id])).rows[0];
}

/**
 * Lanza una consulta en la conexión `client` y espera (hasta 5 s) a que Postgres la tenga bloqueada esperando a otra
 * transacción (`pg_blocking_pids`); si no llega a bloquearse, `waited` es false y la prueba falla con un mensaje claro.
 */
async function waiting<T>(client: pg.PoolClient, query: Promise<T>): Promise<{ result: Promise<T>; waited: boolean }> {
  const pid = (client as unknown as { processID: number }).processID;
  let settled = false;
  const result = query.finally(() => {
    settled = true;
  });
  result.catch(() => undefined);
  let blocked = false;
  for (let i = 0; i < 100 && !blocked && !settled; i++) {
    const { rows } = await pool.query('select cardinality(pg_blocking_pids($1::int)) as n', [pid]);
    blocked = rows[0].n > 0;
    if (!blocked) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!blocked) throw new Error('La segunda conexión no llegó a quedar bloqueada esperando a la primera.');
  return { result, waited: blocked && !settled };
}

/**
 * «Borrar sus datos» bloquea la ficha y, antes de confirmar, la reserva ya la ha encontrado (sin bloquearla): su
 * update espera y, al confirmarse el borrado, no toca ninguna fila. upsert devuelve una ficha nueva, no la anonimizada.
 */
async function raceWithErase(customerId: string, upsert: (c: pg.PoolClient) => Promise<string>) {
  const one = await begin();
  const two = await begin();
  try {
    await one.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: adminId, role: 'authenticated' })]);
    await one.query('set local role authenticated');
    await one.query('select public.anonymize_customer($1)', [customerId]);
    const { result, waited } = await waiting(two, upsert(two));
    await one.query('commit');
    const id = await result;
    await two.query('commit');
    return { id, waited };
  } finally {
    await close(one, two);
  }
}

it('upsert_customer: si la ficha se anonimiza mientras se reserva, la reserva se lleva una ficha nueva', async () => {
  const old = await insertCustomer('Ana Carrera', '+34611000001', 'ana.carrera@example.com');
  const { id, waited } = await raceWithErase(old, async (c) =>
    (await c.query('select public.upsert_customer($1, $2, $3, $4) as id', [restaurantId, 'Ana Carrera', '+34611000001', 'ana.carrera@example.com'])).rows[0].id,
  );
  expect(waited).toBe(true);
  expect(id).not.toBe(old);
  expect(await customer(id)).toEqual(
    expect.objectContaining({ name: 'Ana Carrera', phone: '+34611000001', email: 'ana.carrera@example.com', anonymized_at: null }),
  );
  expect(await customer(old)).toEqual(expect.objectContaining({ name: 'Cliente anonimizado', phone: null, email: null }));
});

it('upsert_online_customer: igual, y el consentimiento va a la ficha nueva', async () => {
  const old = await insertCustomer('Luis Carrera', '+34611000002', 'luis.carrera@example.com');
  const { id, waited } = await raceWithErase(old, async (c) =>
    (await c.query('select public.upsert_online_customer($1, $2, $3, $4, true) as id', [restaurantId, 'Luis Carrera', '+34611000002', 'luis.carrera@example.com']))
      .rows[0].id,
  );
  expect(waited).toBe(true);
  expect(id).not.toBe(old);
  expect(await customer(id)).toEqual(
    expect.objectContaining({ name: 'Luis Carrera', phone: '+34611000002', email: 'luis.carrera@example.com', marketing_opt_in: true, anonymized_at: null }),
  );
  expect(await customer(old)).toEqual(
    expect.objectContaining({ name: 'Cliente anonimizado', phone: null, email: null, marketing_opt_in: false }),
  );
});

it('anonymize_inactive_customers: no anonimiza a quien reserva después de que empiece, aunque ya lo hubiera elegido', async () => {
  // Orden de la tarea: por restaurante e id. La primera ficha la deja esperando (su reserva antigua está bloqueada);
  // la última va detrás de las de relleno, así que todavía no la ha bloqueado cuando llega la reserva nueva.
  const first = await insertCustomer('Primera', null, null, '00000000-0000-4000-8000-000000000000');
  const fillers = 60;
  const ids = [first];
  for (let n = 1; n <= fillers; n++) ids.push(await insertCustomer(`Relleno ${n}`, null, null, `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`));
  const last = await insertCustomer('Última', '+34611000003', null, 'ffffffff-ffff-4fff-bfff-ffffffffffff');
  ids.push(last);
  await pool.query("update public.customers set created_at = now() - interval '4 years' where id = any($1::uuid[])", [ids]);
  const oldReservation = (
    await pool.query(
      `insert into public.reservations (restaurant_id, customer_id, party_size, starts_at, ends_at, status, source)
       values ($1, $2, 2, now() - interval '4 years', now() - interval '4 years' + interval '90 minutes', 'completed', 'phone') returning id`,
      [restaurantId, first],
    )
  ).rows[0].id;

  const blocker = await begin();
  const job = await begin();
  try {
    await blocker.query('select 1 from public.reservations where id = $1 for update', [oldReservation]);
    await job.query('set local role service_role');
    const { result, waited } = await waiting(job, job.query('select public.anonymize_inactive_customers() as n'));
    expect(waited).toBe(true);
    // Mientras tanto, la última reserva para dentro de dos días y confirma (y suelta la reserva antigua).
    await blocker.query(
      `insert into public.reservations (restaurant_id, customer_id, party_size, starts_at, ends_at, status, source, contact_phone)
       values ($1, $2, 2, now() + interval '2 days', now() + interval '2 days 90 minutes', 'confirmed', 'phone', '+34611000003')`,
      [restaurantId, last],
    );
    await blocker.query('commit');
    const n = (await result).rows[0].n;
    await job.query('commit');
    expect(n).toBe(1 + fillers);
  } finally {
    await close(blocker, job);
  }
  expect(await customer(first)).toEqual(expect.objectContaining({ name: 'Cliente anonimizado' }));
  expect(await customer(last)).toEqual(expect.objectContaining({ name: 'Última', phone: '+34611000003', anonymized_at: null }));
  const { rows } = await pool.query('select contact_phone from public.reservations where customer_id = $1', [last]);
  expect(rows).toEqual([{ contact_phone: '+34611000003' }]);
});
