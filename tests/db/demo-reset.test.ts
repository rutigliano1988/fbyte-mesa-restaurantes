import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { generateDemo } from '@/lib/demo/generate';
import { as, asServiceRole, asSuperuser, createUser, expectDbError, insertReservation, insertRestaurant, makePublishable, pool, tx } from './helpers';

afterAll(() => pool.end());

const TODAY = '2026-11-10';
const RESET = 'select public.reset_demo_restaurant($1::jsonb, $2::uuid) as id';

const demo = (id: string = randomUUID()) => generateDemo({ today: TODAY, restaurantId: id }).data;

/** Reinicia la demo como la app (clave de servicio) y vuelve a superusuario. */
async function reset(c: pg.PoolClient, data: unknown, adminId: string): Promise<string> {
  await asServiceRole(c);
  const { rows } = await c.query<{ id: string }>(RESET, [JSON.stringify(data), adminId]);
  await asSuperuser(c);
  return rows[0].id;
}

async function count(c: pg.PoolClient, table: string, restaurantId: string): Promise<number> {
  const { rows } = await c.query<{ n: number }>(`select count(*)::int as n from public.${table} where restaurant_id = $1`, [restaurantId]);
  return rows[0].n;
}

const fbyteUser = (c: pg.PoolClient) => createUser(c, 'soporte@fbyte.es', { platformAdmin: true });

describe('reset_demo_restaurant', () => {
  it('solo la ejecuta service_role', async () => {
    await tx(async (c) => {
      const { rows } = await c.query(
        `select has_function_privilege('anon', 'public.reset_demo_restaurant(jsonb, uuid)', 'execute') as anon,
                has_function_privilege('authenticated', 'public.reset_demo_restaurant(jsonb, uuid)', 'execute') as auth,
                has_function_privilege('service_role', 'public.reset_demo_restaurant(jsonb, uuid)', 'execute') as service`,
      );
      expect(rows[0]).toEqual({ anon: false, auth: false, service: true });
    });
  });

  it('crea la demo entera: publicada, marcada, con su contenido y quien la reinicia de Administrador', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const data = demo();
      const id = await reset(c, data, fbyte.id);
      expect(id).toBe(data.restaurant.id);
      const { rows } = await c.query(
        `select slug, status, is_demo, dpa_accepted_by, dpa_version, published_at is not null as published
           from public.restaurants where id = $1`,
        [id],
      );
      expect(rows[0]).toEqual({ slug: 'demo', status: 'active', is_demo: true, dpa_accepted_by: fbyte.id, dpa_version: data.restaurant.dpa_version, published: true });
      expect(await count(c, 'reservations', id)).toBe(data.reservations.length);
      expect(await count(c, 'reservation_tables', id)).toBe(data.reservation_tables.length);
      expect(await count(c, 'customers', id)).toBe(60);
      expect(await count(c, 'dishes', id)).toBe(26);
      expect(await count(c, 'dish_prices', id)).toBe(data.dish_prices.length);
      expect(await count(c, 'menu_items', id)).toBe(data.menu_items.length);
      expect(await count(c, 'menu_views', id)).toBe(data.menu_views.length);
      expect(await count(c, 'restaurant_photos', id)).toBe(5);
      expect(await count(c, 'services', id)).toBe(12);
      expect(await count(c, 'tables', id)).toBe(14);
      const member = await c.query('select role from public.restaurant_members where restaurant_id = $1 and user_id = $2', [id, fbyte.id]);
      expect(member.rows).toEqual([{ role: 'admin' }]);
      const audit = await c.query('select actor_id, action, details from public.admin_audit_log where restaurant_id = $1', [id]);
      expect(audit.rows).toEqual([{ actor_id: fbyte.id, action: 'demo.reset', details: { previous: null } }]);
    });
  });

  it('los contadores de cada cliente cuadran con sus reservas', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const data = demo();
      const id = await reset(c, data, fbyte.id);
      const wrong = await c.query(
        `select c.id
           from public.customers c
           cross join lateral (
             select count(*) filter (where r.status = 'completed') as visits,
                    count(*) filter (where r.status = 'no_show') as no_shows,
                    count(*) filter (where r.status = 'cancelled_customer') as cancels,
                    max(r.starts_at) filter (where r.status = 'completed') as last_visit
               from public.reservations r where r.customer_id = c.id
           ) s
          where c.restaurant_id = $1
            and (c.visits_count <> s.visits or c.no_show_count <> s.no_shows or c.cancel_count <> s.cancels
                 or c.last_visit_at is distinct from s.last_visit)`,
        [id],
      );
      expect(wrong.rows).toEqual([]);
      const { rows } = await c.query<{ v: number }>('select sum(visits_count)::int as v from public.customers where restaurant_id = $1', [id]);
      expect(rows[0].v).toBe(data.reservations.filter((r) => r.status === 'completed' && r.customer_id).length);
    });
  });

  it('no sale ningún email: la cola vacía, ninguna reserva con avisos y sin avisos al restaurante', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const id = await reset(c, demo(), fbyte.id);
      expect(await count(c, 'email_outbox', id)).toBe(0);
      const { rows } = await c.query<{ n: number }>(
        'select count(*)::int as n from public.reservations where restaurant_id = $1 and (notify_customer or manage_token_hash is not null)',
        [id],
      );
      expect(rows[0].n).toBe(0);
      const s = await c.query('select notify_restaurant from public.booking_settings where restaurant_id = $1', [id]);
      expect(s.rows[0].notify_restaurant).toBe(false);
    });
  });

  it('la mini-web la enseña como demo y el sitemap no la trae', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      await reset(c, demo(), fbyte.id);
      await as(c, null);
      const { rows } = await c.query(
        "select public.get_public_restaurant('demo') as r, (select count(*)::int from public.list_public_slugs() s where s.slug = 'demo') as n",
      );
      expect(rows[0].r.is_demo).toBe(true);
      expect(rows[0].r.name).toBe('Casa Candela');
      expect(rows[0].n).toBe(0);
    });
  });

  it('reiniciar sustituye la demo anterior (también lo que hizo la gente) y deja una sola', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const first = demo();
      await reset(c, first, fbyte.id);
      // Alguien reserva en la demo.
      await insertReservation(c, first.restaurant.id, { startsAt: '2026-11-20T20:00:00Z', source: 'online' });
      const second = demo();
      const id2 = await reset(c, second, fbyte.id);
      const { rows } = await c.query('select id from public.restaurants where is_demo');
      expect(rows).toEqual([{ id: id2 }]);
      expect(await count(c, 'reservations', first.restaurant.id)).toBe(0);
      expect(await count(c, 'customers', first.restaurant.id)).toBe(0);
      const audit = await c.query("select details from public.admin_audit_log where restaurant_id = $1 and action = 'demo.reset'", [id2]);
      expect(audit.rows).toEqual([{ details: { previous: first.restaurant.id } }]);
    });
  });

  it('nunca toca un restaurante real', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const real = await insertRestaurant(c, { name: 'Real', slug: 'rest-real' });
      await makePublishable(c, real);
      await insertReservation(c, real, { startsAt: '2026-11-20T20:00:00Z' });
      await reset(c, demo(), fbyte.id);
      await reset(c, demo(), fbyte.id);
      expect(await count(c, 'reservations', real)).toBe(1);
      const { rows } = await c.query('select status, is_demo from public.restaurants where id = $1', [real]);
      expect(rows[0]).toEqual({ status: 'active', is_demo: false });
    });
  });

  it('DEMO_SLUG_TAKEN si «demo» es de un restaurante real o su dirección antigua, sin tocar nada', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const real = await insertRestaurant(c, { name: 'Real', slug: 'demo' });
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(demo()), fbyte.id], /DEMO_SLUG_TAKEN/);
      await asSuperuser(c);
      const { rows } = await c.query('select slug, is_demo from public.restaurants where id = $1', [real]);
      expect(rows[0]).toEqual({ slug: 'demo', is_demo: false });
    });
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const before = demo();
      await reset(c, before, fbyte.id);
      const real = await insertRestaurant(c, { name: 'Real', slug: 'rest-real' });
      await c.query("insert into public.slug_redirects (old_slug, restaurant_id) values ('demo', $1)", [real]);
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(demo()), fbyte.id], /DEMO_SLUG_TAKEN/);
      await asSuperuser(c);
      const { rows } = await c.query('select id from public.restaurants where is_demo');
      expect(rows).toEqual([{ id: before.restaurant.id }]);
    });
  });

  it('todo o nada: si el contenido no vale, la demo anterior sigue como estaba', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const before = demo();
      await reset(c, before, fbyte.id);
      const bad = demo();
      // Dos reservas activas a la vez en la misma mesa: la BD lo rechaza y no se borra nada.
      const future = bad.reservations.find((r) => r.status === 'confirmed')!;
      const clone = { ...future, id: randomUUID() };
      const tableId = bad.reservation_tables.find((rt) => rt.reservation_id === future.id)!.table_id;
      bad.reservations.push(clone);
      bad.reservation_tables.push({ reservation_id: clone.id, table_id: tableId });
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(bad), fbyte.id], /reservation_tables_no_overlap/);
      await asSuperuser(c);
      const { rows } = await c.query('select id from public.restaurants where is_demo');
      expect(rows).toEqual([{ id: before.restaurant.id }]);
      expect(await count(c, 'reservations', before.restaurant.id)).toBe(before.reservations.length);
    });
  });

  it('FORBIDDEN si quien reinicia no es de FByte; INVALID_INPUT si el JSON no es la demo', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const someone = await createUser(c, 'admin@example.com');
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(demo()), someone.id], /FORBIDDEN/);
      const wrongSlug = demo();
      wrongSlug.restaurant.slug = 'otro';
      await expectDbError(c, RESET, [JSON.stringify(wrongSlug), fbyte.id], /INVALID_INPUT/);
      await expectDbError(c, RESET, ['[]', fbyte.id], /INVALID_INPUT/);
      await expectDbError(c, RESET, [JSON.stringify(demo()), null], /INVALID_INPUT/);
    });
  });
});
