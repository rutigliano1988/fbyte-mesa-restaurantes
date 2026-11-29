import { afterAll, beforeAll, expect, it } from 'vitest';
import type pg from 'pg';
import { asServiceRole, bookableRestaurant, fakeTokenHash, insertCustomer, insertReservation, pool } from './helpers';

// Aquí los datos se confirman de verdad (commit): cada conexión solo ve lo que la otra ya ha confirmado.
// Al acabar se borra el restaurante (en cascada). El resto de pruebas de BD nunca confirman filas de la cola.
let restaurantId = '';
const PENDING = 6;

beforeAll(async () => {
  const c = await pool.connect();
  try {
    await c.query('begin');
    restaurantId = await bookableRestaurant(c, 'cola-concurrente');
    for (let n = 1; n <= PENDING; n++) {
      const customerId = await insertCustomer(c, restaurantId, { name: `Cliente ${n}`, phone: `+3460000020${n}`, email: `cc${n}@example.com` });
      await insertReservation(c, restaurantId, {
        startsAt: new Date(Date.now() + (n + 2) * 86_400_000).toISOString(),
        source: 'online',
        customerId,
        notifyCustomer: true,
        tokenHash: fakeTokenHash(200 + n),
      });
    }
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
});

afterAll(async () => {
  await pool.query('delete from public.restaurants where id = $1', [restaurantId]);
  await pool.end();
});

/** Una conexión como service_role con su transacción abierta. */
async function session(): Promise<pg.PoolClient> {
  const c = await pool.connect();
  await c.query('begin');
  await asServiceRole(c);
  return c;
}

it('dos conexiones reclaman a la vez sobre las mismas pendientes: ningún id se repite y entre las dos cubren todas', async () => {
  const pending = (await pool.query("select id from public.email_outbox where status = 'pending'")).rows.map((r) => r.id as string);
  expect(pending).toHaveLength(PENDING);
  const one = await session();
  const two = await session();
  try {
    const [first, second] = await Promise.all([
      one.query('select id from public.claim_outbox($1)', [4]),
      two.query('select id from public.claim_outbox($1)', [4]),
    ]);
    const ids = [...first.rows, ...second.rows].map((r) => r.id as string);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...pending].sort());
    await one.query('commit');
    await two.query('commit');
  } finally {
    for (const c of [one, two]) {
      await c.query('rollback').catch(() => undefined);
      c.release();
    }
  }
});
