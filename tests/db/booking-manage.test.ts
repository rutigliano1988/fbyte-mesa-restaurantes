import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  addMember,
  as,
  asServiceRole,
  asSuperuser,
  bookableRestaurant,
  createUser,
  expectDbError,
  fakeTokenHash,
  insertCustomer,
  insertReservation,
  insertTable,
  insertZone,
  localSlot,
  outboxKinds,
  pool,
  tx,
} from './helpers';

afterAll(() => pool.end());

const GET = 'select public.get_public_reservation($1, $2) as r';
const MODIFY = 'select public.modify_public_reservation($1, $2, $3, $4, $5) as r';
const CANCEL = 'select public.cancel_public_reservation($1, $2)';
const TOKEN = fakeTokenHash(42);

/** «enlace» (T1 1–2 y T2 2–4 en Terraza) con una reserva online confirmada de Ana dentro de 3 días a las 21:00 en T2. */
async function setup(c: pg.PoolClient, o: { startsAt?: string; status?: 'pending' | 'confirmed' | 'cancelled_restaurant' } = {}) {
  const a = await bookableRestaurant(c, 'enlace');
  const other = await bookableRestaurant(c, 'otro');
  const terraza = await insertZone(c, a, 'Terraza', 0);
  const t = {
    T1: await insertTable(c, a, terraza, { name: 'T1', min: 1, max: 2, position: 0 }),
    T2: await insertTable(c, a, terraza, { name: 'T2', min: 2, max: 4, position: 1 }),
  };
  const slot = await localSlot(c, 3, 21 * 60);
  const customerId = await insertCustomer(c, a, { name: 'Ana García', phone: '+34612345678', email: 'ana@example.com' });
  const id = await insertReservation(c, a, {
    startsAt: o.startsAt ?? slot.at,
    partySize: 3,
    status: o.status ?? 'confirmed',
    source: 'online',
    customerId,
    tableIds: o.status === 'cancelled_restaurant' ? [] : [t.T2],
    notifyCustomer: true,
    tokenHash: TOKEN,
  });
  await c.query("update public.reservations set notes = 'Cumpleaños' where id = $1", [id]);
  return { a, other, terraza, t, slot, id, customerId };
}

async function asService<T>(c: pg.PoolClient, fn: () => Promise<T>): Promise<T> {
  await asServiceRole(c);
  try {
    return await fn();
  } finally {
    await asSuperuser(c);
  }
}

describe('privilegios', () => {
  it('ver, modificar y cancelar con el token: solo service_role; las del panel: authenticated', () =>
    tx(async (c) => {
      const service = [
        'public.get_public_reservation(text, text)',
        'public.modify_public_reservation(text, text, integer, timestamptz, uuid)',
        'public.cancel_public_reservation(text, text)',
      ];
      const helpers = ['public.reservation_by_token(text, text, boolean)', 'public.customer_can_change(public.reservation_status, timestamptz, integer)'];
      for (const fn of [...service, ...helpers]) {
        for (const role of ['anon', 'authenticated']) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(false);
        }
        expect((await c.query("select has_function_privilege('service_role', $1, 'execute') as ok", [fn])).rows[0].ok, fn).toBe(service.includes(fn));
      }
      const panel = [
        'public.create_panel_reservation(uuid, timestamptz, integer, integer, uuid[], boolean, text, text, text, text, text, uuid, boolean, text)',
        'public.update_panel_reservation(uuid, uuid, timestamptz, integer, integer, uuid[], boolean, text, text, boolean, text)',
      ];
      for (const fn of panel) {
        expect((await c.query("select has_function_privilege('authenticated', $1, 'execute') as ok", [fn])).rows[0].ok).toBe(true);
        expect((await c.query("select has_function_privilege('anon', $1, 'execute') as ok", [fn])).rows[0].ok).toBe(false);
      }
      const old = await c.query("select count(*)::int as n from pg_proc where proname in ('create_panel_reservation', 'update_panel_reservation')");
      expect(old.rows[0].n).toBe(2);
    }));
});

describe('get_public_reservation', () => {
  it('datos para la página del enlace, sin teléfono ni email', () =>
    tx(async (c) => {
      const { slot } = await setup(c);
      const r = await asService(c, async () => (await c.query(GET, ['enlace', TOKEN])).rows[0].r);
      expect(r).toMatchObject({
        status: 'confirmed',
        party_size: 3,
        customer_name: 'Ana García',
        notes: 'Cumpleaños',
        locale: 'es',
        zone_name: 'Terraza',
        can_change: true,
        online_enabled: true,
      });
      expect(Date.parse(r.starts_at)).toBe(Date.parse(slot.at));
      expect(Date.parse(r.change_until)).toBe(Date.parse(slot.at) - 2 * 3_600_000);
      expect(JSON.stringify(r)).not.toMatch(/612345678|ana@example\.com/);
    }));

  it('null con un token que no existe, mal formado o de otro restaurante', () =>
    tx(async (c) => {
      await setup(c);
      await asService(c, async () => {
        expect((await c.query(GET, ['enlace', fakeTokenHash(43)])).rows[0].r).toBeNull();
        expect((await c.query(GET, ['enlace', 'no-es-un-token'])).rows[0].r).toBeNull();
        expect((await c.query(GET, ['otro', TOKEN])).rows[0].r).toBeNull();
      });
    }));

  it('dentro del límite de cancelación ya no se puede cambiar', () =>
    tx(async (c) => {
      await setup(c, { startsAt: new Date(Date.now() + 3_600_000).toISOString() });
      const r = await asService(c, async () => (await c.query(GET, ['enlace', TOKEN])).rows[0].r);
      expect(r.can_change).toBe(false);
    }));
});

describe('modify_public_reservation', () => {
  it('cambia día, hora y personas, vuelve a asignar mesa y avisa al cliente y al restaurante', () =>
    tx(async (c) => {
      const { id, t } = await setup(c);
      const later = await localSlot(c, 4, 20 * 60 + 30);
      const r = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 2, later.at, null])).rows[0].r);
      expect(r).toEqual({ status: 'confirmed', table_ids: [t.T1] });
      const { rows } = await c.query('select party_size, starts_at, ends_at from public.reservations where id = $1', [id]);
      expect(rows[0].party_size).toBe(2);
      expect(rows[0].starts_at.toISOString()).toBe(later.at);
      expect(rows[0].ends_at.getTime() - rows[0].starts_at.getTime()).toBe(90 * 60_000);
      expect(await outboxKinds(c, id)).toEqual(['customer_confirmed', 'customer_modified', 'restaurant_modified']);
    }));

  it('su propia mesa no le cuenta como ocupada; con confirmación manual queda pendiente; por encima del máximo, sin mesa', () =>
    tx(async (c) => {
      const { a, id, t, slot } = await setup(c);
      const same = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 4, slot.at, null])).rows[0].r);
      expect(same).toEqual({ status: 'confirmed', table_ids: [t.T2] });
      await c.query('update public.booking_settings set auto_confirm = false, max_online_party = 4 where restaurant_id = $1', [a]);
      const pending = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 3, slot.at, null])).rows[0].r);
      expect(pending).toEqual({ status: 'pending', table_ids: [t.T2] });
      const group = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 9, slot.at, null])).rows[0].r);
      expect(group).toEqual({ status: 'pending', table_ids: [] });
      expect((await c.query('select status from public.reservations where id = $1', [id])).rows[0].status).toBe('pending');
    }));

  it('con confirmación manual, una reserva confirmada conserva su estado si solo cambia la zona o si no cambia nada', () =>
    tx(async (c) => {
      const { a, id, t, slot, terraza } = await setup(c);
      const salon = await insertZone(c, a, 'Salón', 1);
      const t3 = await insertTable(c, a, salon, { name: 'T3', min: 2, max: 4, position: 0 });
      await c.query('update public.booking_settings set auto_confirm = false where restaurant_id = $1', [a]);
      const before = await outboxKinds(c, id);
      // (b) mismos datos: nada cambia, misma mesa y no se encola nada.
      const same = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 3, slot.at, null])).rows[0].r);
      expect(same).toEqual({ status: 'confirmed', table_ids: [t.T2] });
      const sameZone = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 3, slot.at, terraza])).rows[0].r);
      expect(sameZone).toEqual({ status: 'confirmed', table_ids: [t.T2] });
      expect(await outboxKinds(c, id)).toEqual(before);
      // (a) solo la zona: mesa de la zona nueva y sigue confirmada.
      const moved = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 3, slot.at, salon])).rows[0].r);
      expect(moved).toEqual({ status: 'confirmed', table_ids: [t3] });
      expect((await c.query('select status from public.reservations where id = $1', [id])).rows[0].status).toBe('confirmed');
      expect((await c.query('select table_id from public.reservation_tables where reservation_id = $1', [id])).rows).toEqual([{ table_id: t3 }]);
      expect(await outboxKinds(c, id)).toEqual(before);
      // (c) otra hora: pendiente.
      const later = await localSlot(c, 4, 21 * 60);
      const changed = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 3, later.at, null])).rows[0].r);
      expect(changed.status).toBe('pending');
    }));

  it('cambiar solo la zona sin mesa libre en ella: SLOT_TAKEN y nada cambia; una solicitud de grupo sin mesa conserva su estado', () =>
    tx(async (c) => {
      const { a, id, t, slot } = await setup(c);
      const salon = await insertZone(c, a, 'Salón', 1);
      const t3 = await insertTable(c, a, salon, { name: 'T3', min: 2, max: 4, position: 0 });
      await insertReservation(c, a, { startsAt: slot.at, tableIds: [t3] });
      await asServiceRole(c);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 3, slot.at, salon], /SLOT_TAKEN/);
      await asSuperuser(c);
      expect((await c.query('select table_id from public.reservation_tables where reservation_id = $1', [id])).rows).toEqual([{ table_id: t.T2 }]);
      // Solicitud de grupo (sin mesa) confirmada a mano: mismos datos, sigue igual.
      await c.query('update public.booking_settings set auto_confirm = false, max_online_party = 4 where restaurant_id = $1', [a]);
      await c.query('delete from public.reservation_tables where reservation_id = $1', [id]);
      await c.query('update public.reservations set party_size = 9 where id = $1', [id]);
      const group = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 9, slot.at, salon])).rows[0].r);
      expect(group).toEqual({ status: 'confirmed', table_ids: [] });
    }));

  it('mismos datos y otra zona: sin mesa y sin ser grupo se asigna en la zona; un grupo con mesa ignora la zona y la conserva', () =>
    tx(async (c) => {
      const { a, id, t, slot } = await setup(c);
      const salon = await insertZone(c, a, 'Salón', 1);
      const t3 = await insertTable(c, a, salon, { name: 'T3', min: 2, max: 4, position: 0 });
      await c.query('update public.booking_settings set auto_confirm = false, max_online_party = 4 where restaurant_id = $1', [a]);
      // Reserva de 3 sin mesa (no es un grupo): se pide zona y se reasigna con normalidad, conservando el estado.
      await c.query('delete from public.reservation_tables where reservation_id = $1', [id]);
      const assigned = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 3, slot.at, salon])).rows[0].r);
      expect(assigned).toEqual({ status: 'confirmed', table_ids: [t3] });
      // Grupo confirmado al que el equipo puso mesa: la zona se ignora y la mesa no se toca.
      await c.query('delete from public.reservation_tables where reservation_id = $1', [id]);
      await c.query('update public.reservations set party_size = 9 where id = $1', [id]);
      await c.query('insert into public.reservation_tables (reservation_id, table_id, restaurant_id) values ($1, $2, $3)', [id, t.T2, a]);
      const group = await asService(c, async () => (await c.query(MODIFY, ['enlace', TOKEN, 9, slot.at, salon])).rows[0].r);
      expect(group).toEqual({ status: 'confirmed', table_ids: [t.T2] });
      expect((await c.query('select table_id from public.reservation_tables where reservation_id = $1', [id])).rows).toEqual([{ table_id: t.T2 }]);
    }));

  it('sin mesa online libre: SLOT_TAKEN y la reserva se queda como estaba', () =>
    tx(async (c) => {
      const { a, id, t, slot } = await setup(c);
      const other = await localSlot(c, 5, 21 * 60);
      await insertReservation(c, a, { startsAt: other.at, tableIds: [t.T2] });
      await asServiceRole(c);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 3, other.at, null], /SLOT_TAKEN/);
      await asSuperuser(c);
      const { rows } = await c.query('select starts_at from public.reservations where id = $1', [id]);
      expect(rows[0].starts_at.toISOString()).toBe(slot.at);
      expect((await c.query('select table_id from public.reservation_tables where reservation_id = $1', [id])).rows).toEqual([{ table_id: t.T2 }]);
    }));

  it('una zona de otro restaurante: INVALID_INPUT', () =>
    tx(async (c) => {
      const { other, slot } = await setup(c);
      const foreign = await insertZone(c, other, 'Ajena', 0);
      await asServiceRole(c);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 3, slot.at, foreign], /INVALID_INPUT/);
    }));

  it('restaurante no activo: ver da null y modificar y cancelar, NOT_FOUND', () =>
    tx(async (c) => {
      const { a, slot } = await setup(c);
      await c.query("update public.restaurants set status = 'disabled' where id = $1", [a]);
      await asServiceRole(c);
      expect((await c.query(GET, ['enlace', TOKEN])).rows[0].r).toBeNull();
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 3, slot.at, null], /NOT_FOUND/);
      await expectDbError(c, CANCEL, ['enlace', TOKEN], /NOT_FOUND/);
    }));

  it('fuera de plazo, cerrada, sin reserva online, hora que no se ofrece o token de otro restaurante', () =>
    tx(async (c) => {
      const { a } = await setup(c);
      const later = await localSlot(c, 4, 21 * 60);
      const off = await localSlot(c, 4, 21 * 60 + 10);
      await asServiceRole(c);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 2, off.at, null], /SLOT_UNAVAILABLE/);
      await expectDbError(c, MODIFY, ['otro', TOKEN, 2, later.at, null], /NOT_FOUND/);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 0, later.at, null], /INVALID_INPUT/);
      await asSuperuser(c);
      await c.query('update public.booking_settings set online_enabled = false where restaurant_id = $1', [a]);
      await asServiceRole(c);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 2, later.at, null], /BOOKING_CLOSED/);
      await asSuperuser(c);
      await c.query("update public.reservations set starts_at = now() + interval '1 hour', ends_at = now() + interval '150 minutes' where manage_token_hash = $1", [TOKEN]);
      await asServiceRole(c);
      await expectDbError(c, MODIFY, ['enlace', TOKEN, 2, later.at, null], /CHANGE_CLOSED/);
    }));
});

describe('cancel_public_reservation', () => {
  it('dentro de plazo: cancelada por el cliente, cuenta en sus cancelaciones y avisa a los dos', () =>
    tx(async (c) => {
      const { id, customerId } = await setup(c);
      await asService(c, () => c.query(CANCEL, ['enlace', TOKEN]));
      const { rows } = await c.query('select status, previous_status from public.reservations where id = $1', [id]);
      expect(rows[0]).toEqual({ status: 'cancelled_customer', previous_status: 'confirmed' });
      expect((await c.query('select cancel_count from public.customers where id = $1', [customerId])).rows[0].cancel_count).toBe(1);
      expect(await outboxKinds(c, id)).toEqual(['customer_confirmed', 'customer_cancelled', 'restaurant_cancelled']);
      expect((await c.query('select count(*)::int as n from public.reservation_tables where reservation_id = $1 and active', [id])).rows[0].n).toBe(0);
    }));

  it('ya cancelada: CHANGE_CLOSED; con el token de otro restaurante: NOT_FOUND', () =>
    tx(async (c) => {
      await setup(c, { status: 'cancelled_restaurant' });
      await asServiceRole(c);
      await expectDbError(c, CANCEL, ['enlace', TOKEN], /CHANGE_CLOSED/);
      await expectDbError(c, CANCEL, ['otro', TOKEN], /NOT_FOUND/);
    }));

  it('fuera de plazo: CHANGE_CLOSED y la reserva no cambia', () =>
    tx(async (c) => {
      const { id } = await setup(c, { startsAt: new Date(Date.now() + 3_600_000).toISOString() });
      await asServiceRole(c);
      await expectDbError(c, CANCEL, ['enlace', TOKEN], /CHANGE_CLOSED/);
      await asSuperuser(c);
      expect((await c.query('select status from public.reservations where id = $1', [id])).rows[0].status).toBe('confirmed');
    }));

  it('con la reserva online apagada se puede cancelar', () =>
    tx(async (c) => {
      const { a, id } = await setup(c);
      await c.query('update public.booking_settings set online_enabled = false where restaurant_id = $1', [a]);
      await asService(c, () => c.query(CANCEL, ['enlace', TOKEN]));
      expect((await c.query('select status from public.reservations where id = $1', [id])).rows[0].status).toBe('cancelled_customer');
    }));
});

describe('funciones del panel (versiones del 4B)', () => {
  const CREATE = 'select public.create_panel_reservation($1, $2, null, 2, null, false, $3, $4, $5, null, null, $6, $7, $8) as r';
  const CREATE_4A = 'select public.create_panel_reservation($1, $2, null, 2, null, false, $3, $4, $5, null, null) as r';

  async function staffSetup(c: pg.PoolClient) {
    const base = await setup(c);
    const staff = await createUser(c, 'sala@example.com');
    await addMember(c, base.a, staff.id, 'staff');
    return { ...base, staff };
  }

  it('reserva por teléfono con aviso: guarda el id, la huella y el contacto escrito, y manda solo el email al cliente', () =>
    tx(async (c) => {
      const { a, staff, customerId } = await staffSetup(c);
      const at = (await localSlot(c, 6, 21 * 60)).at;
      const id = crypto.randomUUID();
      await as(c, staff);
      const r = (await c.query(CREATE, [a, at, 'Luis', '+34600000001', 'luis@example.com', id, true, fakeTokenHash(500)])).rows[0].r;
      expect(r.id).toBe(id);
      // El teléfono de Ana con otro email: se une a la ficha de Ana (que no cambia de email), pero el contacto de la
      // reserva es lo escrito, y el día del panel lo trae.
      const otherId = crypto.randomUUID();
      await c.query(CREATE, [a, at, 'Ana García', '+34612345678', 'Ana.Otra@Example.com', otherId, true, fakeTokenHash(503)]);
      const day = (await c.query("select public.get_booking_day($1, $2::timestamptz - interval '1 hour', $2::timestamptz + interval '1 hour') as d", [a, at])).rows[0].d;
      expect(day.reservations.find((x: { id: string }) => x.id === otherId)).toMatchObject({
        contact_email: 'ana.otra@example.com',
        contact_phone: '+34612345678',
        customer: { id: customerId, email: 'ana@example.com' },
      });
      await asSuperuser(c);
      const { rows } = await c.query('select notify_customer, manage_token_hash, source, contact_email, contact_phone from public.reservations where id = $1', [id]);
      expect(rows[0]).toEqual({ notify_customer: true, manage_token_hash: fakeTokenHash(500), source: 'phone', contact_email: 'luis@example.com', contact_phone: '+34600000001' });
      expect(await outboxKinds(c, id)).toEqual(['customer_confirmed']);
    }));

  it('sin aviso no se guarda la huella ni sale ningún email; con aviso y sin email: INVALID_INPUT; la llamada del 4A sigue valiendo', () =>
    tx(async (c) => {
      const { a, staff } = await staffSetup(c);
      const at = (await localSlot(c, 6, 21 * 60)).at;
      await as(c, staff);
      const quiet = (await c.query(CREATE, [a, at, 'Luis', '+34600000001', 'luis@example.com', null, false, fakeTokenHash(501)])).rows[0].r;
      await expectDbError(c, CREATE, [a, at, 'Eva', '+34600000002', null, crypto.randomUUID(), true, fakeTokenHash(502)], /INVALID_INPUT/);
      const old = (await c.query(CREATE_4A, [a, at, 'Eva', '+34600000002', null])).rows[0].r;
      await asSuperuser(c);
      for (const id of [quiet.id, old.id]) {
        expect((await c.query('select notify_customer, manage_token_hash from public.reservations where id = $1', [id])).rows[0]).toEqual({
          notify_customer: false,
          manage_token_hash: null,
        });
        expect(await outboxKinds(c, id)).toEqual([]);
      }
    }));

  it('activar los avisos al cambiar una reserva telefónica: pone la huella y manda la confirmación', () =>
    tx(async (c) => {
      const { a, staff, slot } = await staffSetup(c);
      const customerId = await insertCustomer(c, a, { name: 'Eva', phone: '+34600000003', email: 'eva@example.com' });
      const id = await insertReservation(c, a, { startsAt: slot.at, customerId });
      const UPDATE = 'select public.update_panel_reservation($1, $2, $3, 90, 2, $4, true, null, null, $5, $6)';
      await as(c, staff);
      await c.query(UPDATE, [a, id, slot.at, [], true, fakeTokenHash(600)]);
      await asSuperuser(c);
      expect((await c.query('select notify_customer, manage_token_hash from public.reservations where id = $1', [id])).rows[0]).toEqual({
        notify_customer: true,
        manage_token_hash: fakeTokenHash(600),
      });
      expect(await outboxKinds(c, id)).toEqual(['customer_confirmed']);
      const noEmail = await insertReservation(c, a, { startsAt: slot.at, customerId: await insertCustomer(c, a, { name: 'Sin email', phone: '+34600000004' }) });
      await as(c, staff);
      await expectDbError(c, UPDATE, [a, noEmail, slot.at, [], true, fakeTokenHash(601)], /NO_CUSTOMER_EMAIL/);
      // null: no se tocan los avisos; cambiar la hora avisa del cambio.
      const later = (await localSlot(c, 4, 21 * 60)).at;
      await c.query('select public.update_panel_reservation($1, $2, $3, 90, 2, $4, true, null, null)', [a, id, later, []]);
      await asSuperuser(c);
      expect(await outboxKinds(c, id)).toEqual(['customer_confirmed', 'customer_modified']);
      // Ficha sin email, pero la reserva tiene email de contacto: se puede activar.
      const contactOnly = await insertReservation(c, a, {
        startsAt: slot.at,
        customerId: await insertCustomer(c, a, { name: 'Solo contacto', phone: '+34600000005' }),
        contactEmail: 'contacto@example.com',
      });
      await as(c, staff);
      await c.query(UPDATE, [a, contactOnly, slot.at, [], true, fakeTokenHash(602)]);
      await asSuperuser(c);
      expect(await outboxKinds(c, contactOnly)).toEqual(['customer_confirmed']);
    }));

  it('desactivar los avisos (false): apaga notify_customer y no encola nada', () =>
    tx(async (c) => {
      const { a, staff, slot, id } = await staffSetup(c);
      const before = await outboxKinds(c, id);
      await as(c, staff);
      await c.query('select public.update_panel_reservation($1, $2, $3, 90, 3, $4, true, null, null, false, null)', [a, id, slot.at, []]);
      await asSuperuser(c);
      expect((await c.query('select notify_customer from public.reservations where id = $1', [id])).rows[0].notify_customer).toBe(false);
      expect(await outboxKinds(c, id)).toEqual(before);
      // Cambiar también la hora sin avisos: tampoco se avisa del cambio.
      const later = (await localSlot(c, 4, 21 * 60)).at;
      await as(c, staff);
      await c.query('select public.update_panel_reservation($1, $2, $3, 90, 3, $4, true, null, null)', [a, id, later, []]);
      expect(await outboxKinds(c, id)).toEqual(before);
      expect(await outboxKinds(c, id)).not.toContain('customer_modified');
    }));
});
