import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { as, asSuperuser, customersSetup, expectDbError, insertCustomer, patchCustomer, pool, tx, type TestUser } from './helpers';

afterAll(() => pool.end());

type Listed = { total: number; customers: { id: string; name: string; marketing_opt_in: boolean; anonymized_at: string | null }[] };

const SEARCH = 'select public.search_customers($1, $2, $3, $4, $5, $6) as r';

async function search(
  c: pg.PoolClient,
  user: TestUser,
  restaurantId: string,
  o: { q?: string; tag?: string | null; filter?: string | null; order?: string; page?: number } = {},
): Promise<Listed> {
  await as(c, user);
  const { rows } = await c.query(SEARCH, [restaurantId, o.q ?? '', o.tag ?? null, o.filter ?? null, o.order ?? 'last_visit', o.page ?? 1]);
  await asSuperuser(c);
  return rows[0].r as Listed;
}

const names = (l: Listed) => l.customers.map((x) => x.name);

describe('privilegios', () => {
  it('search_customers y search_text, para el panel; el registro: solo lectura para el panel y nada para anon', () =>
    tx(async (c) => {
      const fns: [string, Record<string, boolean>][] = [
        ['public.search_customers(uuid, text, text, text, text, integer)', { anon: false, authenticated: true, service_role: false }],
        ['public.search_text(text)', { anon: false, authenticated: true }],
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
      ] as const) {
        expect(
          (await c.query("select has_table_privilege($1, 'public.customer_audit_log', $2) as ok", [role, privilege])).rows[0].ok,
          `${role} ${privilege}`,
        ).toBe(ok);
      }
    }));

  it('el registro lo lee el Administrador (y FByte en soporte); Encargado, Sala y otro restaurante no ven nada', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const customer = await insertCustomer(c, a);
      await c.query("insert into public.customer_audit_log (restaurant_id, customer_id, action) values ($1, $2, 'marketing_revoked')", [a, customer]);
      for (const [user, n] of [
        [admin, 1],
        [fbyte, 1],
        [manager, 0],
        [staff, 0],
        [otherAdmin, 0],
      ] as const) {
        await as(c, user);
        expect((await c.query('select 1 from public.customer_audit_log')).rowCount, user.email).toBe(n);
      }
      await as(c, admin);
      await expectDbError(
        c,
        "insert into public.customer_audit_log (restaurant_id, customer_id, action) values ($1, $2, 'anonymized')",
        [a, customer],
        /permission denied/,
      );
      await as(c, null);
      await expectDbError(c, 'select 1 from public.customer_audit_log', [], /permission denied/);
    }));

  it('el registro no admite entradas mal formadas: CSV sin cliente y con número; el resto, con cliente y sin número', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const customer = await insertCustomer(c, a);
      const ins = 'insert into public.customer_audit_log (restaurant_id, customer_id, action, rows) values ($1, $2, $3, $4)';
      await expectDbError(c, ins, [a, customer, 'exported_csv', 3], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, null, 'exported_csv', null], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, null, 'anonymized', null], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, customer, 'downloaded_data', 1], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, null, 'exported_csv', -1], /customer_audit_log_rows_check/);
    }));
});

describe('search_customers', () => {
  it('los tres roles buscan en su restaurante (y FByte en soporte); otro restaurante, no', () =>
    tx(async (c) => {
      const { a, b, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      await insertCustomer(c, a, { name: 'Ana', phone: '+34600000001' });
      await insertCustomer(c, b, { name: 'Berta', phone: '+34600000002' });
      for (const user of [admin, manager, staff, fbyte]) expect(names(await search(c, user, a)), user.email).toEqual(['Ana']);
      await as(c, otherAdmin);
      await expectDbError(c, SEARCH, [a, '', null, null, 'last_visit', 1], /FORBIDDEN/);
      await as(c, null);
      await expectDbError(c, SEARCH, [a, '', null, null, 'last_visit', 1], /permission denied/);
    }));

  it('busca sin mayúsculas ni acentos en el nombre y el email, y por dígitos en el teléfono', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      await insertCustomer(c, a, { name: 'José Núñez', phone: '+34612345678', email: 'pepe@example.com' });
      await insertCustomer(c, a, { name: 'Ana Ibáñez', phone: '+447700900123', email: 'ana@correo.es' });
      await insertCustomer(c, a, { name: '100% Paco_', phone: null, email: null });
      for (const [q, expected] of [
        ['jose', ['José Núñez']],
        ['NUÑEZ', ['José Núñez']],
        ['  ibanez ', ['Ana Ibáñez']],
        ['CORREO.ES', ['Ana Ibáñez']],
        ['612 34 56', ['José Núñez']],
        ['+34 612', ['José Núñez']],
        ['0044 7700', ['Ana Ibáñez']],
        ['%', ['100% Paco_']],
        ['_', ['100% Paco_']],
        ['nadie', []],
      ] as const) {
        expect(names(await search(c, admin, a, { q })).sort(), q).toEqual([...expected].sort());
      }
      // Con menos de 3 dígitos no se busca en los teléfonos (casi todos tendrían un 6).
      expect(names(await search(c, admin, a, { q: '61' }))).toEqual([]);
    }));

  it('filtros: etiqueta, consentimiento comercial, no-shows y sin visitas en 6 meses; los anonimizados, solo con su filtro', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const vip = await insertCustomer(c, a, { name: 'Vip', phone: '+34600000001' });
      const opted = await insertCustomer(c, a, { name: 'Con permiso', phone: '+34600000002' });
      const noShow = await insertCustomer(c, a, { name: 'Faltón', phone: '+34600000003' });
      const old = await insertCustomer(c, a, { name: 'Antiguo', phone: '+34600000004' });
      const recent = await insertCustomer(c, a, { name: 'Reciente', phone: '+34600000005' });
      const gone = await insertCustomer(c, a, { name: 'Cliente anonimizado', phone: null });
      await patchCustomer(c, vip, { tags: ['vip', 'regular'] });
      await patchCustomer(c, opted, { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() });
      await patchCustomer(c, noShow, { no_show_count: 2 });
      await patchCustomer(c, old, { created_at: '2020-01-01T10:00:00Z', last_visit_at: '2020-06-01T20:00:00Z' });
      await patchCustomer(c, recent, { created_at: '2020-01-01T10:00:00Z', last_visit_at: new Date().toISOString() });
      await patchCustomer(c, gone, { anonymized_at: new Date().toISOString(), marketing_opt_in: false });
      expect(names(await search(c, admin, a, { tag: 'vip' }))).toEqual(['Vip']);
      expect(names(await search(c, admin, a, { tag: 'problem' }))).toEqual([]);
      expect(names(await search(c, admin, a, { filter: 'marketing' }))).toEqual(['Con permiso']);
      expect(names(await search(c, admin, a, { filter: 'no_shows' }))).toEqual(['Faltón']);
      expect(names(await search(c, admin, a, { filter: 'inactive' }))).toEqual(['Antiguo']);
      expect(names(await search(c, admin, a, { filter: 'anonymized' }))).toEqual(['Cliente anonimizado']);
      const all = await search(c, admin, a, { order: 'name' });
      expect(all.total).toBe(5);
      expect(names(all)).not.toContain('Cliente anonimizado');
    }));

  it('sin visitas en 6 meses: un cliente sin ninguna visita sale si se dio de alta hace más de 6 meses, y no si es reciente', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const antiguo = await insertCustomer(c, a, { name: 'Sin visitas antiguo', phone: '+34600000001' });
      const nuevo = await insertCustomer(c, a, { name: 'Sin visitas nuevo', phone: '+34600000002' });
      const day = 24 * 60 * 60 * 1000;
      await patchCustomer(c, antiguo, { last_visit_at: null, created_at: new Date(Date.now() - 240 * day).toISOString() });
      await patchCustomer(c, nuevo, { last_visit_at: null, created_at: new Date(Date.now() - 30 * day).toISOString() });
      expect(names(await search(c, admin, a, { filter: 'inactive' }))).toEqual(['Sin visitas antiguo']);
    }));

  it('ordena por última visita (sin visita, al final), por nombre (sin acentos) o por visitas', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const carmen = await insertCustomer(c, a, { name: 'carmen', phone: '+34600000001' });
      const alvaro = await insertCustomer(c, a, { name: 'Álvaro', phone: '+34600000002' });
      const beatriz = await insertCustomer(c, a, { name: 'Beatriz', phone: '+34600000003' });
      await patchCustomer(c, carmen, { visits_count: 1, last_visit_at: '2026-01-10T20:00:00Z' });
      await patchCustomer(c, beatriz, { visits_count: 5, last_visit_at: '2025-12-01T20:00:00Z' });
      await patchCustomer(c, alvaro, { visits_count: 0 });
      expect(names(await search(c, admin, a))).toEqual(['carmen', 'Beatriz', 'Álvaro']);
      expect(names(await search(c, admin, a, { order: 'name' }))).toEqual(['Álvaro', 'Beatriz', 'carmen']);
      expect(names(await search(c, admin, a, { order: 'visits' }))).toEqual(['Beatriz', 'carmen', 'Álvaro']);
    }));

  it('50 por página, con el total', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      for (let i = 0; i < 55; i++) {
        await insertCustomer(c, a, { name: `Cliente ${String(i).padStart(2, '0')}`, phone: `+3460000${String(i).padStart(4, '0')}` });
      }
      const first = await search(c, admin, a, { order: 'name' });
      const second = await search(c, admin, a, { order: 'name', page: 2 });
      expect(first.total).toBe(55);
      expect(first.customers).toHaveLength(50);
      expect(names(first)[0]).toBe('Cliente 00');
      expect(names(second)).toEqual(['Cliente 50', 'Cliente 51', 'Cliente 52', 'Cliente 53', 'Cliente 54']);
      expect((await search(c, admin, a, { order: 'name', page: 3 })).customers).toEqual([]);
    }));

  it('rechaza página, etiqueta, filtro u orden desconocidos y búsquedas de más de 100 caracteres', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      await as(c, admin);
      for (const args of [
        [a, '', null, null, 'last_visit', 0],
        [a, '', null, null, 'last_visit', 10001],
        [a, '', 'gold', null, 'last_visit', 1],
        [a, '', null, 'todos', 'last_visit', 1],
        [a, '', null, null, 'random', 1],
        [a, 'x'.repeat(101), null, null, 'last_visit', 1],
      ]) {
        await expectDbError(c, SEARCH, args, /INVALID_INPUT/);
      }
    }));
});
