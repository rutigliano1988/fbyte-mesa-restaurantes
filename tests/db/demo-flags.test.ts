import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  addMember,
  as,
  createUser,
  expectDbError,
  insertDish,
  insertItem,
  insertMenu,
  insertReservation,
  insertRestaurant,
  insertSection,
  makePublishable,
  pool,
  tx,
} from './helpers';

afterAll(() => pool.end());

// «Ahora» de platform_stats: 20/11/2026 (este mes = noviembre en Madrid).
const NOW = '2026-11-20T12:00:00Z';

/** Restaurante publicado con una carta con un plato; con demo = true, es la demo. */
async function restaurant(c: pg.PoolClient, slug: string, demo = false): Promise<string> {
  const id = await insertRestaurant(c, { name: `Rest ${slug}`, slug });
  await makePublishable(c, id);
  const menu = await insertMenu(c, id);
  const section = await insertSection(c, id, menu);
  await insertItem(c, id, section, { dishId: await insertDish(c, id) });
  if (demo) await c.query('update public.restaurants set is_demo = true where id = $1', [id]);
  return id;
}

describe('marca is_demo', () => {
  it('por defecto es false, como mucho hay una demo y desde la app nadie la cambia', async () => {
    await tx(async (c) => {
      const a = await restaurant(c, 'rest-a');
      const { rows } = await c.query<{ is_demo: boolean }>('select is_demo from public.restaurants where id = $1', [a]);
      expect(rows[0].is_demo).toBe(false);
      await restaurant(c, 'demo', true);
      await expectDbError(c, 'update public.restaurants set is_demo = true where id = $1', [a], /restaurants_one_demo_idx/);
      const admin = await createUser(c, 'admin@example.com');
      await addMember(c, a, admin.id, 'admin');
      await as(c, admin);
      await expectDbError(c, 'update public.restaurants set is_demo = true where id = $1', [a], /permission denied/);
    });
  });

  it('la mini-web (anon) dice si es la demo', async () => {
    await tx(async (c) => {
      await restaurant(c, 'rest-a');
      await restaurant(c, 'demo', true);
      await as(c, null);
      const { rows } = await c.query("select public.get_public_restaurant('demo') as d, public.get_public_restaurant('rest-a') as r");
      expect(rows[0].d.is_demo).toBe(true);
      expect(rows[0].d.slug).toBe('demo');
      expect(rows[0].d.name).toBe('Rest demo');
      expect(rows[0].r.is_demo).toBe(false);
    });
  });

  it('el sitemap (list_public_slugs y list_public_menus) no trae la demo', async () => {
    await tx(async (c) => {
      await restaurant(c, 'rest-a');
      await restaurant(c, 'demo', true);
      await as(c, null);
      const slugs = (await c.query<{ slug: string }>('select slug from public.list_public_slugs()')).rows.map((r) => r.slug);
      const menus = (await c.query<{ slug: string }>('select slug from public.list_public_menus()')).rows.map((r) => r.slug);
      expect(slugs).toContain('rest-a');
      expect(slugs).not.toContain('demo');
      expect(menus).toContain('rest-a');
      expect(menus).not.toContain('demo');
    });
  });

  it('platform_stats no cuenta la demo: ni su estado, ni sus reservas, ni el origen, ni el top', async () => {
    await tx(async (c) => {
      const fbyte = await createUser(c, 'soporte@fbyte.es', { platformAdmin: true });
      const a = await restaurant(c, 'rest-a');
      const d = await restaurant(c, 'demo', true);
      await insertReservation(c, a, { startsAt: '2026-11-10T13:00:00Z', status: 'confirmed', source: 'online' });
      for (let i = 0; i < 3; i++) {
        await insertReservation(c, d, { startsAt: '2026-11-10T13:00:00Z', status: 'completed', source: 'phone' });
      }
      await as(c, fbyte);
      const { rows } = await c.query('select public.platform_stats($1::timestamptz) as s', [NOW]);
      const s = rows[0].s as {
        restaurants: { active: number };
        this_month: number;
        by_source: { source: string; reservations: number }[];
        top: { id: string }[];
      };
      expect(s.restaurants.active).toBe(1);
      expect(s.this_month).toBe(1);
      expect(s.by_source.find((x) => x.source === 'phone')?.reservations).toBe(0);
      expect(s.top.map((t) => t.id)).toEqual([a]);
    });
  });
});
