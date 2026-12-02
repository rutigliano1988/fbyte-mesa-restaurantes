import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  auditEntries,
  customersSetup,
  expectDbError,
  fakeTokenHash,
  insertCustomer,
  insertReservation,
  patchCustomer,
  pool,
  tx,
  type ReservationStatus,
} from './helpers';

afterAll(() => pool.end());

const ANONYMIZE = 'select public.anonymize_customer($1)';
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

/** Ana, con todos sus datos, consentimiento, contadores y una reserva pasada con contacto, notas, enlace y avisos. */
async function fullCustomer(c: pg.PoolClient, restaurantId: string) {
  const id = await insertCustomer(c, restaurantId, { name: 'Ana García', phone: '+34612345678', email: 'ana@example.com' });
  await patchCustomer(c, id, {
    notes: 'Le gusta la mesa del fondo.',
    tags: ['vip', 'regular'],
    marketing_opt_in: true,
    marketing_opt_in_at: '2026-01-10T10:00:00Z',
    visits_count: 3,
    no_show_count: 1,
    cancel_count: 2,
    last_visit_at: '2026-06-01T19:00:00Z',
  });
  const reservation = await insertReservation(c, restaurantId, {
    startsAt: at(-30),
    status: 'completed',
    source: 'online',
    customerId: id,
    notifyCustomer: true,
    tokenHash: fakeTokenHash(1),
    contactEmail: 'ana.reserva@example.com',
    contactPhone: '+34699999999',
  });
  await c.query(
    `update public.reservations set notes = 'Cumpleaños', internal_notes = 'Pidió tarta', privacy_accepted_at = now() - interval '31 days'
      where id = $1`,
    [reservation],
  );
  return { id, reservation };
}

async function outbox(c: pg.PoolClient, restaurantId: string, reservationId: string, status: string, kind = 'customer_confirmed'): Promise<string> {
  await asSuperuser(c);
  const { rows } = await c.query(
    'insert into public.email_outbox (restaurant_id, reservation_id, kind, status) values ($1, $2, $3, $4) returning id',
    [restaurantId, reservationId, kind, status],
  );
  return rows[0].id;
}

describe('privilegios', () => {
  it('borrar, para usuarios autenticados (dentro, solo el Administrador); las auxiliares, para nadie', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.anonymize_customer(uuid)', { anon: false, authenticated: true, service_role: false }],
        ['public.anonymize_customer_data(uuid, uuid)', { anon: false, authenticated: false, service_role: false }],
        ['public.customer_has_upcoming(uuid, uuid, timestamp with time zone)', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));

  it('Encargado, Sala, otro restaurante y FByte en soporte no anonimizan; anon tampoco', () =>
    tx(async (c) => {
      const { a, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      for (const user of [manager, staff, otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, ANONYMIZE, [id], /FORBIDDEN/);
      }
      await as(c, null);
      await expectDbError(c, ANONYMIZE, [id], /permission denied/);
      await asSuperuser(c);
      expect((await c.query('select anonymized_at from public.customers where id = $1', [id])).rows[0].anonymized_at).toBeNull();
    }));
});

describe('anonymize_customer', () => {
  it('borra los datos de la ficha y deja los contadores; lo anota con quién', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      const other = await insertCustomer(c, a, { name: 'Otra Ficha', phone: '+34600000099', email: 'otra@example.com' });
      await patchCustomer(c, other, { notes: 'Alergia al marisco', tags: ['vip'], marketing_opt_in: true, marketing_opt_in_at: '2026-05-01T10:00:00Z' });
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asSuperuser(c);
      expect((await c.query('select name, email, phone, notes, tags, marketing_opt_in, marketing_opt_in_at, anonymized_at from public.customers where id = $1', [other])).rows[0]).toEqual({
        name: 'Otra Ficha',
        email: 'otra@example.com',
        phone: '+34600000099',
        notes: 'Alergia al marisco',
        tags: ['vip'],
        marketing_opt_in: true,
        marketing_opt_in_at: new Date('2026-05-01T10:00:00Z'),
        anonymized_at: null,
      });
      const row = (await c.query('select * from public.customers where id = $1', [id])).rows[0];
      expect(row).toMatchObject({
        name: 'Cliente anonimizado',
        email: null,
        phone: null,
        notes: null,
        tags: [],
        marketing_opt_in: false,
        marketing_opt_in_at: null,
        visits_count: 3,
        no_show_count: 1,
        cancel_count: 2,
      });
      expect(row.anonymized_at).not.toBeNull();
      expect(row.last_visit_at.toISOString()).toBe('2026-06-01T19:00:00.000Z');
      expect(await auditEntries(c, a)).toEqual([{ customer_id: id, action: 'anonymized', actor_id: admin.id, rows: null }]);
    }));

  it('sus reservas se quedan sin contacto, notas ni enlace, y sin avisos; las de otros clientes, intactas', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id, reservation } = await fullCustomer(c, a);
      const other = await insertReservation(c, a, {
        startsAt: at(-20),
        status: 'completed',
        source: 'online',
        customerId: await insertCustomer(c, a, { name: 'Luis', phone: '+34600000002' }),
        notifyCustomer: true,
        tokenHash: fakeTokenHash(2),
        contactEmail: 'luis@example.com',
      });
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asSuperuser(c);
      const r = (await c.query('select * from public.reservations where id = $1', [reservation])).rows[0];
      expect(r).toMatchObject({
        contact_email: null,
        contact_phone: null,
        notes: null,
        internal_notes: null,
        manage_token_hash: null,
        notify_customer: false,
        status: 'completed',
        party_size: 2,
        source: 'online',
        customer_id: id,
      });
      expect(r.privacy_accepted_at).not.toBeNull();
      expect((await c.query('select contact_email, manage_token_hash from public.reservations where id = $1', [other])).rows[0]).toEqual({
        contact_email: 'luis@example.com',
        manage_token_hash: fakeTokenHash(2),
      });
    }));

  it('el enlace del email deja de funcionar', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      await asServiceRole(c);
      expect((await c.query("select public.get_public_reservation('rest-a', $1) as r", [fakeTokenHash(1)])).rows[0].r).not.toBeNull();
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asServiceRole(c);
      expect((await c.query("select public.get_public_reservation('rest-a', $1) as r", [fakeTokenHash(1)])).rows[0].r).toBeNull();
    }));

  it('sus emails por enviar (pendientes, enviándose o fallidos) se descartan; los enviados se quedan; no se anota ninguno nuevo', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id, reservation } = await fullCustomer(c, a);
      const pending = await outbox(c, a, reservation, 'pending');
      const sending = await outbox(c, a, reservation, 'sending', 'customer_modified');
      const failed = await outbox(c, a, reservation, 'failed', 'customer_cancelled');
      const sent = await outbox(c, a, reservation, 'sent', 'customer_pending');
      const otherCustomer = await insertCustomer(c, a, { name: 'Otro cliente', phone: '+34600000098' });
      const otherReservation = await insertReservation(c, a, { startsAt: new Date(Date.now() + 10 * 86_400_000).toISOString(), customerId: otherCustomer });
      const otherPending = await outbox(c, a, otherReservation, 'pending');
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asSuperuser(c);
      const rows = (await c.query('select id, status::text, last_error from public.email_outbox where reservation_id = $1', [reservation])).rows;
      expect(rows).toHaveLength(4);
      expect(Object.fromEntries(rows.map((r) => [r.id, [r.status, r.last_error]]))).toEqual({
        [pending]: ['skipped', 'ANONYMIZED'],
        [sending]: ['skipped', 'ANONYMIZED'],
        [failed]: ['skipped', 'ANONYMIZED'],
        [sent]: ['sent', null],
      });
      expect((await c.query('select status::text, last_error from public.email_outbox where id = $1', [otherPending])).rows[0]).toEqual({
        status: 'pending',
        last_error: null,
      });
    }));

  it('no se puede con reservas pendientes o confirmadas por delante, ni en mesa; sí con pasadas o canceladas', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const cases: [ReservationStatus, number, boolean][] = [
        ['pending', 2, false],
        ['confirmed', 2, false],
        ['seated', -0.01, false],
        ['pending', -2, true],
        ['confirmed', -2, true],
        ['cancelled_customer', 2, true],
        ['cancelled_restaurant', 2, true],
        ['rejected', 2, true],
        ['no_show', -2, true],
        ['completed', -2, true],
      ];
      for (const [i, [status, days, ok]] of cases.entries()) {
        const id = await insertCustomer(c, a, { name: `Cliente ${i}`, phone: `+3460000010${i}` });
        await insertReservation(c, a, { startsAt: at(days), status, customerId: id });
        await as(c, admin);
        if (ok) await c.query(ANONYMIZE, [id]);
        else await expectDbError(c, ANONYMIZE, [id], /HAS_UPCOMING_RESERVATIONS/);
        await asSuperuser(c);
        const anonymized = (await c.query('select anonymized_at from public.customers where id = $1', [id])).rows[0].anonymized_at;
        expect(anonymized !== null, `${status} ${days}`).toBe(ok);
      }
    }));

  it('una ficha ya anonimizada: CUSTOMER_ANONYMIZED (y no se anota dos veces)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await expectDbError(c, ANONYMIZE, [id], /CUSTOMER_ANONYMIZED/);
      expect(await auditEntries(c, a)).toHaveLength(1);
    }));
});
