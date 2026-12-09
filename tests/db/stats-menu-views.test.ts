import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  customersSetup,
  expectDbError,
  insertMenu,
  insertRestaurant,
  menuViewRows,
  pool,
  statsRestaurant,
  tx,
} from './helpers';

afterAll(() => pool.end());

const RECORD = 'select public.record_menu_view($1, $2, $3::timestamptz)';
const AT = '2026-06-10T10:00:00Z';

async function record(c: pg.PoolClient, slug: string, menuId: string | null, at = AT): Promise<void> {
  await asServiceRole(c);
  await c.query(RECORD, [slug, menuId, at]);
  await asSuperuser(c);
}

describe('privilegios de las visitas a la carta', () => {
  it('record_menu_view solo la ejecuta service_role; menu_views_since, nadie; la tabla: solo lectura para el panel', () =>
    tx(async (c) => {
      const fns: [string, Record<string, boolean>][] = [
        ['public.record_menu_view(text, uuid, timestamptz)', { anon: false, authenticated: false, service_role: true }],
        ['public.menu_views_since()', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of fns) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
      for (const [role, privilege, ok] of [
        ['authenticated', 'select', true],
        ['authenticated', 'insert', false],
        ['authenticated', 'update', false],
        ['authenticated', 'delete', false],
        ['anon', 'select', false],
        ['service_role', 'select', false],
        ['service_role', 'insert', false],
        ['service_role', 'update', false],
      ] as const) {
        expect(
          (await c.query("select has_table_privilege($1, 'public.menu_views', $2) as ok", [role, privilege])).rows[0].ok,
          `${role} ${privilege}`,
        ).toBe(ok);
      }
    }));

  it('las visitas las leen el Administrador, el Encargado y FByte; Sala, otro restaurante y anon, no', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const menu = await insertMenu(c, a);
      await record(c, 'rest-a', menu);
      for (const [user, n] of [
        [admin, 1],
        [manager, 1],
        [fbyte, 1],
        [staff, 0],
        [otherAdmin, 0],
      ] as const) {
        await as(c, user);
        expect((await c.query('select 1 from public.menu_views')).rowCount, user.email).toBe(n);
      }
      await as(c, admin);
      await expectDbError(c, 'insert into public.menu_views (restaurant_id, menu_id, day) values ($1, $2, current_date)', [a, menu], /permission denied/);
      await expectDbError(c, 'update public.menu_views set views = 99', [], /permission denied/);
      await as(c, null);
      await expectDbError(c, 'select 1 from public.menu_views', [], /permission denied/);
    }));
});

describe('record_menu_view', () => {
  it('una carta activa de un restaurante activo suma 1 a la fila del día', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const menu = await insertMenu(c, a);
      await record(c, 'rest-a', menu);
      await record(c, '  REST-A ', menu);
      await record(c, 'rest-a', menu, '2026-06-11T10:00:00Z');
      expect(await menuViewRows(c, a)).toEqual([
        { menu_id: menu, day: '2026-06-10', views: 2 },
        { menu_id: menu, day: '2026-06-11', views: 1 },
      ]);
    }));

  it('el día es el del restaurante: a las 23:30 UTC ya es mañana en Madrid, pero no en Canarias', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-m');
      const b = await statsRestaurant(c, 'rest-c', { timezone: 'Atlantic/Canary' });
      const menuA = await insertMenu(c, a);
      const menuB = await insertMenu(c, b);
      await record(c, 'rest-m', menuA, '2026-06-30T22:30:00Z');
      await record(c, 'rest-c', menuB, '2026-06-30T22:30:00Z');
      expect((await menuViewRows(c, a)).map((r) => r.day)).toEqual(['2026-07-01']);
      expect((await menuViewRows(c, b)).map((r) => r.day)).toEqual(['2026-06-30']);
    }));

  it('no hace nada con una carta inactiva, de otro restaurante, sin carta o con el slug de un restaurante no activo', () =>
    tx(async (c) => {
      const { a, b } = await customersSetup(c);
      const inactive = await insertMenu(c, a, { active: false });
      const fromB = await insertMenu(c, b);
      const setup = await insertRestaurant(c, { name: 'Rest S', slug: 'rest-s', status: 'setup' });
      const disabled = await insertRestaurant(c, { name: 'Rest D', slug: 'rest-d', status: 'disabled' });
      const setupMenu = await insertMenu(c, setup);
      const disabledMenu = await insertMenu(c, disabled);
      await record(c, 'rest-a', inactive);
      await record(c, 'rest-a', fromB);
      await record(c, 'rest-a', null);
      await record(c, 'no-existe', fromB);
      await record(c, 'rest-s', setupMenu);
      await record(c, 'rest-d', disabledMenu);
      await record(c, 'rest-a', '00000000-0000-4000-8000-000000000000');
      for (const r of [a, b, setup, disabled]) expect(await menuViewRows(c, r)).toEqual([]);
    }));

  it('al borrar la carta se borran sus visitas', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const menu = await insertMenu(c, a);
      await record(c, 'rest-a', menu);
      await c.query('delete from public.menus where id = $1', [menu]);
      expect(await menuViewRows(c, a)).toEqual([]);
    }));

  it('menu_views_since es el día (en Madrid) en que se aplicó la migración: hoy o, como mucho, ayer', () =>
    tx(async (c) => {
      const { rows } = await c.query(
        `select public.menu_views_since() between (now() at time zone 'Europe/Madrid')::date - 1
                                              and (now() at time zone 'Europe/Madrid')::date as ok`,
      );
      expect(rows[0].ok).toBe(true);
    }));
});
