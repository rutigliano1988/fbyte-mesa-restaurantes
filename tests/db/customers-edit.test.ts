import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asSuperuser,
  auditEntries,
  customersSetup,
  expectDbError,
  insertCustomer,
  patchCustomer,
  pool,
  tx,
  type TestUser,
} from './helpers';

afterAll(() => pool.end());

const UPDATE = 'select public.update_customer($1, $2, $3, $4, $5, $6)';
const REVOKE = 'select public.revoke_customer_marketing($1)';
const EXPORT = 'select public.log_customer_export($1, $2)';
const DOWNLOAD = 'select public.log_customer_download($1)';

async function customerRow(c: pg.PoolClient, id: string) {
  await asSuperuser(c);
  return (
    await c.query(
      'select name, phone, email, notes, tags, marketing_opt_in, marketing_opt_in_at, anonymized_at from public.customers where id = $1',
      [id],
    )
  ).rows[0];
}

async function call(c: pg.PoolClient, user: TestUser, sql: string, params: unknown[]): Promise<void> {
  await as(c, user);
  await c.query(sql, params);
  await asSuperuser(c);
}

describe('privilegios', () => {
  it('las del panel, solo para usuarios autenticados; las auxiliares, para nadie', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.update_customer(uuid, text, text, text, text, text[])', { anon: false, authenticated: true, service_role: false }],
        ['public.revoke_customer_marketing(uuid)', { anon: false, authenticated: true, service_role: false }],
        ['public.log_customer_export(uuid, integer)', { anon: false, authenticated: true, service_role: false }],
        ['public.log_customer_download(uuid)', { anon: false, authenticated: true, service_role: false }],
        [
          'public.log_customer_action(uuid, uuid, public.customer_audit_action, uuid, integer)',
          { anon: false, authenticated: false, service_role: false },
        ],
        ['public.lock_customer_for(uuid, public.member_role[])', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));

  it('nadie del panel escribe en customers directamente', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await as(c, admin);
      await expectDbError(c, 'update public.customers set marketing_opt_in = true where id = $1', [id], /permission denied/);
      await expectDbError(c, 'update public.customers set name = $2 where id = $1', [id, 'Otro'], /permission denied/);
      await expectDbError(c, 'delete from public.customers where id = $1', [id], /permission denied/);
    }));

  it('no hay forma de dar el consentimiento comercial desde el panel ni desde fuera', () =>
    tx(async (c) => {
      const { rows } = await c.query(`
        select p.oid::regprocedure::text as fn
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and exists (select 1 from unnest(coalesce(p.proargnames, '{}')) a where a ilike '%marketing%')
           and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
      // La única que lo recibe es create_public_reservation, y es solo de service_role (la reserva online).
      expect(rows).toEqual([]);
    }));
});

describe('update_customer', () => {
  it('Sala edita nombre, teléfono, email, notas y etiquetas (normalizados) sin tocar el consentimiento', () =>
    tx(async (c) => {
      const { a, staff } = await customersSetup(c);
      const id = await insertCustomer(c, a, { name: 'Ana', phone: '+34600000001', email: 'ana@example.com' });
      await patchCustomer(c, id, { marketing_opt_in: true, marketing_opt_in_at: '2026-11-30T10:00:00Z' });
      await call(c, staff, UPDATE, [id, '  Ana García ', '+34611111111', ' ANA.G@Example.com ', 'Mesa junto a la ventana.\nSin gluten\tsiempre.', ['regular', 'vip', 'vip']]);
      expect(await customerRow(c, id)).toMatchObject({
        name: 'Ana García',
        phone: '+34611111111',
        email: 'ana.g@example.com',
        notes: 'Mesa junto a la ventana.\nSin gluten\tsiempre.',
        tags: ['vip', 'regular'],
        marketing_opt_in: true,
      });
      expect((await customerRow(c, id)).marketing_opt_in_at.toISOString()).toBe('2026-11-30T10:00:00.000Z');
      // Vacíos: sin teléfono, sin email, sin notas y sin etiquetas.
      await call(c, staff, UPDATE, [id, 'Ana', ' ', '', '  ', []]);
      expect(await customerRow(c, id)).toMatchObject({ name: 'Ana', phone: null, email: null, notes: null, tags: [] });
      // Editar no deja nada en el registro.
      expect(await auditEntries(c, a)).toEqual([]);
    }));

  it('otro restaurante, FByte en soporte, una ficha que no existe y anon: no', () =>
    tx(async (c) => {
      const { a, otherAdmin, fbyte } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      for (const user of [otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, UPDATE, [id, 'X', null, null, null, []], /FORBIDDEN/);
      }
      await expectDbError(c, UPDATE, ['00000000-0000-4000-8000-000000000000', 'X', null, null, null, []], /FORBIDDEN/);
      await as(c, null);
      await expectDbError(c, UPDATE, [id, 'X', null, null, null, []], /permission denied/);
      expect((await customerRow(c, id)).name).toBe('Ana García');
    }));

  it('teléfono o email de otra ficha del restaurante: DUPLICATE_PHONE / DUPLICATE_EMAIL; de otro restaurante, sí', () =>
    tx(async (c) => {
      const { a, b, manager } = await customersSetup(c);
      const ana = await insertCustomer(c, a, { name: 'Ana', phone: '+34600000001', email: 'ana@example.com' });
      await insertCustomer(c, a, { name: 'Luis', phone: '+34600000002', email: 'luis@example.com' });
      await insertCustomer(c, b, { name: 'Berta', phone: '+34600000003', email: 'berta@example.com' });
      await as(c, manager);
      await expectDbError(c, UPDATE, [ana, 'Ana', '+34600000002', null, null, []], /DUPLICATE_PHONE/);
      await expectDbError(c, UPDATE, [ana, 'Ana', null, 'LUIS@example.com', null, []], /DUPLICATE_EMAIL/);
      await c.query(UPDATE, [ana, 'Ana', '+34600000001', 'ana@example.com', null, []]);
      await c.query(UPDATE, [ana, 'Ana', '+34600000003', 'berta@example.com', null, []]);
      expect(await customerRow(c, ana)).toMatchObject({ phone: '+34600000003', email: 'berta@example.com' });
    }));

  it('rechaza datos no válidos y caracteres de control (en las notas valen salto de línea y tabulador)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await as(c, admin);
      for (const args of [
        ['', null, null, null, []],
        ['x'.repeat(121), null, null, null, []],
        ['Ana\u0007', null, null, null, []],
        ['Ana\u0085', null, null, null, []],
        ['Ana', '612345678', null, null, []],
        ['Ana', null, 'no-es-un-email', null, []],
        ['Ana', null, `${'x'.repeat(250)}@a.es`, null, []],
        ['Ana', null, null, 'x'.repeat(501), []],
        ['Ana', null, null, 'Hola\u001b', []],
        ['Ana', null, null, 'Línea\r\nOtra', []],
        ['Ana', null, null, null, ['gold']],
        ['Ana', null, null, null, ['vip', null]],
      ]) {
        await expectDbError(c, UPDATE, [id, ...args], /INVALID_INPUT/);
      }
      await c.query(UPDATE, [id, 'Ana', null, null, `${'x'.repeat(498)}\n\t`, null]);
    }));

  it('una ficha anonimizada no se edita', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a, { name: 'Cliente anonimizado', phone: null });
      await patchCustomer(c, id, { anonymized_at: new Date().toISOString() });
      await as(c, admin);
      await expectDbError(c, UPDATE, [id, 'Ana', null, null, null, []], /CUSTOMER_ANONYMIZED/);
    }));
});

describe('revoke_customer_marketing', () => {
  it('Sala lo quita (sin fecha) y queda anotado con quién; la segunda vez no hace nada', () =>
    tx(async (c) => {
      const { a, staff } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() });
      await call(c, staff, REVOKE, [id]);
      expect(await customerRow(c, id)).toMatchObject({ marketing_opt_in: false, marketing_opt_in_at: null });
      await call(c, staff, REVOKE, [id]);
      expect(await customerRow(c, id)).toMatchObject({ marketing_opt_in: false });
      expect(await auditEntries(c, a)).toEqual([{ customer_id: id, action: 'marketing_revoked', actor_id: staff.id, rows: null }]);
    }));

  it('otro restaurante y FByte en soporte: no; anonimizada: CUSTOMER_ANONYMIZED', () =>
    tx(async (c) => {
      const { a, admin, otherAdmin, fbyte } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() });
      for (const user of [otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, REVOKE, [id], /FORBIDDEN/);
      }
      await patchCustomer(c, id, { anonymized_at: new Date().toISOString() });
      await as(c, admin);
      await expectDbError(c, REVOKE, [id], /CUSTOMER_ANONYMIZED/);
      expect((await customerRow(c, id)).marketing_opt_in).toBe(true);
    }));
});

describe('log_customer_export y log_customer_download', () => {
  it('el Administrador anota la exportación (cuántos, sin cliente) y la descarga (con cliente)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await call(c, admin, EXPORT, [a, 12]);
      await call(c, admin, DOWNLOAD, [id]);
      const entries = await auditEntries(c, a);
      expect(entries).toHaveLength(2);
      expect(entries).toContainEqual({ customer_id: null, action: 'exported_csv', actor_id: admin.id, rows: 12 });
      expect(entries).toContainEqual({ customer_id: id, action: 'downloaded_data', actor_id: admin.id, rows: null });
    }));

  it('Encargado, Sala, otro restaurante y FByte en soporte: no; ni números negativos ni fichas anonimizadas', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      for (const user of [manager, staff, otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, EXPORT, [a, 1], /FORBIDDEN/);
        await expectDbError(c, DOWNLOAD, [id], /FORBIDDEN/);
      }
      await as(c, admin);
      await expectDbError(c, EXPORT, [a, -1], /INVALID_INPUT/);
      await patchCustomer(c, id, { anonymized_at: new Date().toISOString() });
      await as(c, admin);
      await expectDbError(c, DOWNLOAD, [id], /CUSTOMER_ANONYMIZED/);
      expect(await auditEntries(c, a)).toEqual([]);
    }));

  it('el registro no guarda datos personales: solo ids, la acción, el número y la fecha', () =>
    tx(async (c) => {
      const { rows } = await c.query(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'customer_audit_log' order by ordinal_position",
      );
      expect(rows.map((r) => r.column_name)).toEqual(['id', 'restaurant_id', 'customer_id', 'action', 'actor_id', 'rows', 'created_at']);
    }));
});
