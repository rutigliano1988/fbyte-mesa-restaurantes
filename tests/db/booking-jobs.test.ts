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
  outboxKinds,
  pool,
  tx,
} from './helpers';

afterAll(() => pool.end());

type Row = { id: string; kind: string; status: string; attempts: number; last_error: string | null; provider_id: string | null; next_attempt_at: Date };

/** «cola» con una reserva online confirmada de Ana (que ya deja un customer_confirmed pendiente en la cola). */
async function setup(c: pg.PoolClient) {
  const a = await bookableRestaurant(c, 'cola');
  const b = await bookableRestaurant(c, 'otra-cola');
  const customerId = await insertCustomer(c, a, { name: 'Ana', email: 'ana@example.com' });
  const reservationId = await insertReservation(c, a, {
    startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    source: 'online',
    customerId,
    notifyCustomer: true,
    tokenHash: fakeTokenHash(1),
  });
  const outboxId = (await c.query('select id from public.email_outbox where reservation_id = $1', [reservationId])).rows[0].id as string;
  return { a, b, customerId, reservationId, outboxId };
}

async function row(c: pg.PoolClient, id: string): Promise<Row> {
  await asSuperuser(c);
  return (await c.query('select id, kind::text, status::text, attempts, last_error, provider_id, next_attempt_at from public.email_outbox where id = $1', [id])).rows[0];
}

async function service<T>(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<T[]> {
  await asServiceRole(c);
  const { rows } = await c.query(sql, params);
  await asSuperuser(c);
  return rows as T[];
}

const claim = (c: pg.PoolClient, limit = 10) => service<{ id: string; attempts: number }>(c, 'select * from public.claim_outbox($1)', [limit]);
const finish = (c: pg.PoolClient, id: string, ok: boolean, provider: string | null, error: string | null, attempts = 1) =>
  service(c, 'select public.finish_outbox($1, $2, $3, $4, $5::smallint)', [id, ok, provider, error, attempts]);
const skip = (c: pg.PoolClient, id: string, reason: string, attempts = 1) =>
  service(c, 'select public.skip_outbox($1, $2, $3::smallint)', [id, reason, attempts]);
const minutesFromNow = (d: Date) => Math.round((d.getTime() - Date.now()) / 60_000);

describe('privilegios', () => {
  it('la cola: solo service_role; reintentar: el panel; la tarea horaria: nadie (la ejecuta pg_cron)', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.claim_outbox(integer)', { anon: false, authenticated: false, service_role: true }],
        ['public.finish_outbox(uuid, boolean, text, text, smallint)', { anon: false, authenticated: false, service_role: true }],
        ['public.skip_outbox(uuid, text, smallint)', { anon: false, authenticated: false, service_role: true }],
        ['public.outbox_email_data(uuid)', { anon: false, authenticated: false, service_role: true }],
        ['public.retry_outbox(uuid, uuid)', { anon: false, authenticated: true, service_role: false }],
        ['public.run_hourly_jobs()', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));
});

describe('claim_outbox y finish_outbox', () => {
  it('reclama los pendientes (gasta un intento) y no los vuelve a dar mientras se envían', () =>
    tx(async (c) => {
      const { outboxId } = await setup(c);
      const first = await claim(c);
      expect(first.map((r) => [r.id, r.attempts])).toEqual([[outboxId, 1]]);
      const r = await row(c, outboxId);
      expect(r.status).toBe('sending');
      expect(minutesFromNow(r.next_attempt_at)).toBe(10);
      expect(await claim(c)).toEqual([]);
    }));

  it('bien: enviado con el id del proveedor', () =>
    tx(async (c) => {
      const { outboxId } = await setup(c);
      await claim(c);
      await finish(c, outboxId, true, 'em_123', null);
      expect(await row(c, outboxId)).toMatchObject({ status: 'sent', provider_id: 'em_123', last_error: null });
      expect((await c.query('select sent_at from public.email_outbox where id = $1', [outboxId])).rows[0].sent_at).not.toBeNull();
    }));

  it('mal: reintenta a los 15 min, luego a la hora, y al tercer fallo queda fallido', () =>
    tx(async (c) => {
      const { outboxId } = await setup(c);
      const again = async () => {
        await c.query("update public.email_outbox set next_attempt_at = now() - interval '1 minute' where id = $1", [outboxId]);
        expect((await claim(c)).map((r) => r.id)).toEqual([outboxId]);
      };
      await claim(c);
      await finish(c, outboxId, false, null, 'validation_error');
      let r = await row(c, outboxId);
      expect(r).toMatchObject({ status: 'pending', attempts: 1, last_error: 'validation_error' });
      expect(minutesFromNow(r.next_attempt_at)).toBe(15);
      await again();
      await finish(c, outboxId, false, null, null, 2);
      r = await row(c, outboxId);
      expect(r).toMatchObject({ status: 'pending', attempts: 2, last_error: 'SEND_FAILED' });
      expect(minutesFromNow(r.next_attempt_at)).toBe(60);
      await again();
      await finish(c, outboxId, false, null, 'NETWORK', 3);
      expect(await row(c, outboxId)).toMatchObject({ status: 'failed', attempts: 3, last_error: 'NETWORK' });
      expect(await claim(c)).toEqual([]);
    }));

  it('un envío que se quedó a medias más de 10 min se reclama otra vez; con 3 intentos gastados, fallido', () =>
    tx(async (c) => {
      const { outboxId } = await setup(c);
      await claim(c);
      await c.query("update public.email_outbox set next_attempt_at = now() - interval '1 minute' where id = $1", [outboxId]);
      expect((await claim(c)).map((r) => [r.id, r.attempts])).toEqual([[outboxId, 2]]);
      await c.query("update public.email_outbox set attempts = 3, next_attempt_at = now() - interval '1 minute' where id = $1", [outboxId]);
      expect(await claim(c)).toEqual([]);
      expect(await row(c, outboxId)).toMatchObject({ status: 'failed', last_error: 'TIMEOUT' });
    }));

  it('respeta el límite y solo toca filas que se están enviando', () =>
    tx(async (c) => {
      const { a, outboxId } = await setup(c);
      const second = await insertReservation(c, a, {
        startsAt: new Date(Date.now() + 4 * 86_400_000).toISOString(),
        source: 'online',
        customerId: await insertCustomer(c, a, { name: 'Luis', phone: '+34600000002', email: 'luis@example.com' }),
        notifyCustomer: true,
        tokenHash: fakeTokenHash(2),
      });
      expect(await claim(c, 1)).toHaveLength(1);
      expect(await claim(c, 1)).toHaveLength(1);
      expect(await outboxKinds(c, second)).toEqual(['customer_confirmed']);
      await skip(c, outboxId, 'NOT_CONFIRMED');
      expect(await row(c, outboxId)).toMatchObject({ status: 'skipped', last_error: 'NOT_CONFIRMED' });
      await finish(c, outboxId, true, 'em_x', null);
      expect((await row(c, outboxId)).status).toBe('skipped');
    }));
});

describe('finish_outbox y skip_outbox cierran su propio reclamo', () => {
  it('un resultado con un intento antiguo (la fila se reclamó otra vez) no hace nada', () =>
    tx(async (c) => {
      const { outboxId } = await setup(c);
      await claim(c);
      await c.query("update public.email_outbox set next_attempt_at = now() - interval '1 minute' where id = $1", [outboxId]);
      expect((await claim(c)).map((r) => [r.id, r.attempts])).toEqual([[outboxId, 2]]);
      // El primer envío (reclamo 1) termina tarde: ni cierra ni descarta la fila que ahora lleva el reclamo 2.
      await finish(c, outboxId, true, 'em_viejo', null, 1);
      await skip(c, outboxId, 'NOT_CONFIRMED', 1);
      expect(await row(c, outboxId)).toMatchObject({ status: 'sending', attempts: 2, provider_id: null, last_error: null });
      await finish(c, outboxId, true, 'em_nuevo', null, 2);
      expect(await row(c, outboxId)).toMatchObject({ status: 'sent', provider_id: 'em_nuevo' });
    }));
});

describe('retry_outbox', () => {
  it('un miembro reintenta un email fallido de su restaurante; nada más', () =>
    tx(async (c) => {
      const { a, b, outboxId } = await setup(c);
      const staff = await createUser(c, 'sala@example.com');
      const other = await createUser(c, 'otro@example.com');
      await addMember(c, a, staff.id, 'staff');
      await addMember(c, b, other.id, 'admin');
      await as(c, staff);
      await expectDbError(c, 'select public.retry_outbox($1, $2)', [a, outboxId], /NOT_RETRYABLE/);
      await asSuperuser(c);
      await c.query("update public.email_outbox set status = 'failed', attempts = 3, last_error = 'NETWORK' where id = $1", [outboxId]);
      await as(c, other);
      await expectDbError(c, 'select public.retry_outbox($1, $2)', [a, outboxId], /FORBIDDEN/);
      await expectDbError(c, 'select public.retry_outbox($1, $2)', [b, outboxId], /NOT_RETRYABLE/);
      await as(c, staff);
      await c.query('select public.retry_outbox($1, $2)', [a, outboxId]);
      expect(await row(c, outboxId)).toMatchObject({ status: 'pending', attempts: 0, last_error: null });
    }));
});

describe('outbox_email_data', () => {
  const data = async (c: pg.PoolClient, id: string) => (await service<{ d: Record<string, unknown> }>(c, 'select public.outbox_email_data($1) as d', [id]))[0].d;

  it('trae los datos actuales y el destinatario de cada tipo', () =>
    tx(async (c) => {
      const { a, reservationId, outboxId } = await setup(c);
      const d = await data(c, outboxId);
      expect(d).toMatchObject({
        kind: 'customer_confirmed',
        to: 'ana@example.com',
        skip: null,
        reservation: {
          id: reservationId,
          status: 'confirmed',
          party_size: 2,
          locale: 'es',
          source: 'online',
          manage_token_hash: fakeTokenHash(1),
          // Sin contacto propio (insertado a mano): el de la ficha.
          contact_email: 'ana@example.com',
          contact_phone: '+34612345678',
        },
        customer: { name: 'Ana', email: 'ana@example.com', no_show_count: 0 },
        restaurant: { id: a, slug: 'cola', name: 'Rest cola', contact_email: 'hola@cola.es', timezone: 'Europe/Madrid' },
        cancel_limit_hours: 2,
      });
      await c.query("update public.customers set email = 'nuevo@example.com' where email = 'ana@example.com'");
      expect((await data(c, outboxId)).to).toBe('nuevo@example.com');
      // Con contacto en la reserva (lo que se escribió al reservar), manda ese.
      await c.query("update public.reservations set contact_email = 'ana.reserva@example.com', contact_phone = '+34699111222' where id = $1", [reservationId]);
      expect(await data(c, outboxId)).toMatchObject({
        to: 'ana.reserva@example.com',
        reservation: { contact_email: 'ana.reserva@example.com', contact_phone: '+34699111222' },
        customer: { email: 'nuevo@example.com' },
      });
      await c.query("insert into public.email_outbox (restaurant_id, reservation_id, kind) values ($1, $2, 'restaurant_new')", [a, reservationId]);
      const toRestaurant = (await c.query("select id from public.email_outbox where kind = 'restaurant_new'")).rows[0].id;
      expect((await data(c, toRestaurant)).to).toBe('hola@cola.es');
      await c.query("update public.booking_settings set notification_email = 'avisos@cola.es' where restaurant_id = $1", [a]);
      expect((await data(c, toRestaurant)).to).toBe('avisos@cola.es');
      await c.query('update public.booking_settings set notify_restaurant = false where restaurant_id = $1', [a]);
      expect(await data(c, toRestaurant)).toMatchObject({ to: null, skip: 'NO_RECIPIENT' });
    }));

  it('confirmación, aviso de pendiente o de cambio de una reserva que ya no está viva: NOT_ACTIVE', () =>
    tx(async (c) => {
      const { a, reservationId } = await setup(c);
      const ids: Record<string, string> = {};
      for (const kind of ['customer_pending', 'customer_confirmed', 'customer_modified']) {
        ids[kind] = (await c.query('insert into public.email_outbox (restaurant_id, reservation_id, kind) values ($1, $2, $3) returning id', [a, reservationId, kind])).rows[0].id;
      }
      for (const status of ['pending', 'confirmed', 'seated']) {
        await c.query('update public.reservations set status = $2 where id = $1', [reservationId, status]);
        for (const id of Object.values(ids)) expect((await data(c, id)).skip).toBeNull();
      }
      for (const status of ['completed', 'cancelled_customer', 'cancelled_restaurant', 'rejected', 'no_show']) {
        await c.query('update public.reservations set status = $2 where id = $1', [reservationId, status]);
        for (const id of Object.values(ids)) expect((await data(c, id)).skip).toBe('NOT_ACTIVE');
      }
    }));

  it('cancelación y rechazo: solo mientras la reserva siga cancelada o rechazada; si no, STALE', () =>
    tx(async (c) => {
      const { a, reservationId } = await setup(c);
      const ids: Record<string, string> = {};
      for (const kind of ['customer_cancelled', 'restaurant_cancelled', 'customer_rejected']) {
        ids[kind] = (await c.query('insert into public.email_outbox (restaurant_id, reservation_id, kind) values ($1, $2, $3) returning id', [a, reservationId, kind])).rows[0].id;
      }
      const expected: Record<string, Record<string, string | null>> = {
        pending: { customer_cancelled: 'STALE', restaurant_cancelled: 'STALE', customer_rejected: 'STALE' },
        confirmed: { customer_cancelled: 'STALE', restaurant_cancelled: 'STALE', customer_rejected: 'STALE' },
        seated: { customer_cancelled: 'STALE', restaurant_cancelled: 'STALE', customer_rejected: 'STALE' },
        completed: { customer_cancelled: 'STALE', restaurant_cancelled: 'STALE', customer_rejected: 'STALE' },
        no_show: { customer_cancelled: 'STALE', restaurant_cancelled: 'STALE', customer_rejected: 'STALE' },
        cancelled_customer: { customer_cancelled: null, restaurant_cancelled: null, customer_rejected: 'STALE' },
        cancelled_restaurant: { customer_cancelled: null, restaurant_cancelled: null, customer_rejected: 'STALE' },
        rejected: { customer_cancelled: 'STALE', restaurant_cancelled: 'STALE', customer_rejected: null },
      };
      for (const [status, skips] of Object.entries(expected)) {
        await c.query('update public.reservations set status = $2 where id = $1', [reservationId, status]);
        for (const [kind, skip] of Object.entries(skips)) expect((await data(c, ids[kind])).skip, `${status} ${kind}`).toBe(skip);
      }
    }));

  it('cancelar y deshacer antes de que salga el aviso: el de cancelación se descarta (STALE) y el de confirmación sigue', () =>
    tx(async (c) => {
      const { a, reservationId, outboxId } = await setup(c);
      const staff = await createUser(c, 'sala@example.com');
      await addMember(c, a, staff.id, 'staff');
      // El de la confirmación ya salió.
      await c.query("update public.email_outbox set status = 'sent' where id = $1", [outboxId]);
      await as(c, staff);
      await c.query("select public.set_reservation_status($1, $2, 'cancelled_restaurant')", [a, reservationId]);
      await c.query('select public.undo_reservation_status($1, $2)', [a, reservationId]);
      await asSuperuser(c);
      const pending = (
        await c.query<{ id: string; kind: string }>("select id, kind::text from public.email_outbox where reservation_id = $1 and status = 'pending' order by created_at, kind", [reservationId])
      ).rows;
      expect(pending.map((r) => r.kind)).toEqual(['customer_cancelled', 'customer_confirmed']);
      const [cancelled, confirmed] = pending;
      expect((await data(c, cancelled.id)).skip).toBe('STALE');
      expect((await data(c, confirmed.id)).skip).toBeNull();
      // El rechazo deshecho, igual.
      await c.query("update public.reservations set status = 'pending' where id = $1", [reservationId]);
      await as(c, staff);
      await c.query("select public.set_reservation_status($1, $2, 'rejected')", [a, reservationId]);
      await c.query('select public.undo_reservation_status($1, $2)', [a, reservationId]);
      await asSuperuser(c);
      const rejected = (await c.query<{ id: string }>("select id from public.email_outbox where reservation_id = $1 and kind = 'customer_rejected'", [reservationId])).rows[0].id;
      expect((await data(c, rejected)).skip).toBe('STALE');
    }));

  it('motivos para no enviar: sin avisos, recordatorio de una que ya no está confirmada, restaurante no activo', () =>
    tx(async (c) => {
      const { a, reservationId, outboxId } = await setup(c);
      await c.query("insert into public.email_outbox (restaurant_id, reservation_id, kind) values ($1, $2, 'customer_reminder')", [a, reservationId]);
      const reminder = (await c.query("select id from public.email_outbox where kind = 'customer_reminder'")).rows[0].id;
      await c.query("update public.reservations set status = 'cancelled_restaurant' where id = $1", [reservationId]);
      expect((await data(c, reminder)).skip).toBe('NOT_CONFIRMED');
      await c.query('update public.reservations set notify_customer = false where id = $1', [reservationId]);
      expect((await data(c, outboxId)).skip).toBe('NO_RECIPIENT');
      await c.query("update public.restaurants set status = 'disabled' where id = $1", [a]);
      expect((await data(c, outboxId)).skip).toBe('RESTAURANT_NOT_ACTIVE');
      expect((await service<{ d: unknown }>(c, 'select public.outbox_email_data($1) as d', [crypto.randomUUID()]))[0].d).toBeNull();
    }));
});

describe('run_hourly_jobs', () => {
  const run = async (c: pg.PoolClient) => {
    await asSuperuser(c);
    return (await c.query('select public.run_hourly_jobs() as r')).rows[0].r;
  };

  async function reservationAt(
    c: pg.PoolClient,
    restaurantId: string,
    n: number,
    hoursFromNow: number,
    o: { status?: 'confirmed' | 'pending' | 'seated'; notify?: boolean; createdHoursAgo?: number; email?: string | null; contactEmail?: string } = {},
  ) {
    const email = o.email === undefined ? `c${n}@example.com` : o.email;
    const customerId = await insertCustomer(c, restaurantId, { name: `Cliente ${n}`, phone: `+3460000010${n}`, email });
    const id = await insertReservation(c, restaurantId, {
      startsAt: new Date(Date.now() + hoursFromNow * 3_600_000).toISOString(),
      status: o.status ?? 'confirmed',
      source: 'online',
      customerId,
      notifyCustomer: o.notify ?? true,
      tokenHash: fakeTokenHash(100 + n),
      contactEmail: o.contactEmail,
    });
    await c.query("update public.reservations set created_at = now() - make_interval(hours => $2) where id = $1", [id, o.createdHoursAgo ?? 48]);
    return { id, customerId };
  }

  it('recordatorio para las confirmadas de dentro de 23–25 h con avisos y email (de la reserva o de la ficha), creadas hace más de 6 h; solo uno', () =>
    tx(async (c) => {
      const { a } = await setup(c);
      const yes = await reservationAt(c, a, 1, 24);
      const contactOnly = await reservationAt(c, a, 7, 24, { email: null, contactEmail: 'c7.reserva@example.com' });
      const nobody = await reservationAt(c, a, 8, 24, { email: null });
      const tooSoon = await reservationAt(c, a, 2, 22);
      const tooLate = await reservationAt(c, a, 3, 26);
      const fresh = await reservationAt(c, a, 4, 24, { createdHoursAgo: 2 });
      const quiet = await reservationAt(c, a, 5, 24, { notify: false });
      const pending = await reservationAt(c, a, 6, 24, { status: 'pending' });
      expect(await run(c)).toMatchObject({ reminders: 2, called: false });
      expect(await outboxKinds(c, yes.id)).toEqual(['customer_confirmed', 'customer_reminder']);
      expect(await outboxKinds(c, contactOnly.id)).toEqual(['customer_confirmed', 'customer_reminder']);
      for (const other of [tooSoon, tooLate, fresh, quiet, pending, nobody]) {
        expect(await outboxKinds(c, other.id)).not.toContain('customer_reminder');
      }
      expect(await run(c)).toMatchObject({ reminders: 0 });
    }));

  it('no recuerda a quien tiene la ficha anonimizada, pero sí a quien no tiene ficha y dejó email de contacto', () =>
    tx(async (c) => {
      const { a } = await setup(c);
      const gone = await reservationAt(c, a, 1, 24, { contactEmail: 'c1.reserva@example.com' });
      const noCustomer = await insertReservation(c, a, {
        startsAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
        source: 'walk_in', // la única que puede no tener ficha
        customerId: null,
        notifyCustomer: true,
        tokenHash: fakeTokenHash(150),
        contactEmail: 'sin.ficha@example.com',
      });
      await c.query("update public.reservations set created_at = now() - interval '48 hours' where id = $1", [noCustomer]);
      await c.query('update public.customers set anonymized_at = now() where id = $1', [gone.customerId]);
      expect(await run(c)).toMatchObject({ reminders: 1 });
      expect(await outboxKinds(c, gone.id)).not.toContain('customer_reminder');
      expect(await outboxKinds(c, noCustomer)).toContain('customer_reminder');
    }));

  it('cierra las «en mesa» 2 h después de acabar (actor del sistema: sin emails) y cuenta la visita', () =>
    tx(async (c) => {
      const { a } = await setup(c);
      const old = await reservationAt(c, a, 1, -5, { status: 'seated' });
      const recent = await reservationAt(c, a, 2, -2, { status: 'seated' });
      expect(await run(c)).toMatchObject({ completed: 1 });
      expect((await c.query('select status, previous_status from public.reservations where id = $1', [old.id])).rows[0]).toEqual({
        status: 'completed',
        previous_status: 'seated',
      });
      expect((await c.query('select status from public.reservations where id = $1', [recent.id])).rows[0].status).toBe('seated');
      expect((await c.query('select visits_count from public.customers where id = $1', [old.customerId])).rows[0].visits_count).toBe(1);
      expect(await outboxKinds(c, old.id)).toEqual([]);
    }));

  it('borra los intentos de hace 23 h o más (con la tarea cada hora, ninguna huella dura más de 24 h); los de 22 h, no', () =>
    tx(async (c) => {
      await c.query(`insert into public.rate_limits (key, window_start, hits) values ('vieja', now() - interval '2 days', 3),
                       ('23h', now() - interval '23 hours', 2), ('22h', now() - interval '22 hours', 2), ('nueva', now(), 1)`);
      expect(await run(c)).toMatchObject({ purged: 2 });
      expect((await c.query('select key from public.rate_limits order by key collate "C"')).rows).toEqual([{ key: '22h' }, { key: 'nueva' }]);
    }));

  it('con pg_net y los secretos de Vault avisa a la app; sin secretos, no', () =>
    tx(async (c) => {
      await c.query('create schema net');
      await c.query('create table net.calls (url text, body jsonb, headers jsonb, timeout_milliseconds integer)');
      await c.query(`create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 2000)
                     returns bigint language sql as $$ insert into net.calls values (url, body, headers, timeout_milliseconds) returning 1::bigint $$`);
      await c.query('create schema vault');
      await c.query('create table vault.decrypted_secrets (name text, decrypted_secret text)');
      expect(await run(c)).toMatchObject({ called: false });
      await c.query("insert into vault.decrypted_secrets values ('mesa_site_url', 'https://mesa.example.com/'), ('mesa_cron_secret', 's3cr3t')");
      expect(await run(c)).toMatchObject({ called: true });
      expect((await c.query('select * from net.calls')).rows).toEqual([
        {
          url: 'https://mesa.example.com/api/cron/hourly',
          body: {},
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer s3cr3t' },
          timeout_milliseconds: 30000,
        },
      ]);
    }));

  it('si el aviso a la app falla, los recordatorios, los cierres y la limpieza se quedan hechos y devuelve called: false', () =>
    tx(async (c) => {
      const { a } = await setup(c);
      const reminder = await reservationAt(c, a, 1, 24);
      const seated = await reservationAt(c, a, 2, -5, { status: 'seated' });
      await c.query("insert into public.rate_limits (key, window_start, hits) values ('vieja', now() - interval '2 days', 3)");
      await c.query('create schema net');
      await c.query(`create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 2000)
                     returns bigint language plpgsql as $$ begin raise exception 'sin permiso para pg_net'; end $$`);
      await c.query('create schema vault');
      await c.query('create table vault.decrypted_secrets (name text, decrypted_secret text)');
      await c.query("insert into vault.decrypted_secrets values ('mesa_site_url', 'https://mesa.example.com/'), ('mesa_cron_secret', 's3cr3t')");
      expect(await run(c)).toMatchObject({ reminders: 1, completed: 1, purged: 1, called: false });
      expect(await outboxKinds(c, reminder.id)).toContain('customer_reminder');
      expect((await c.query('select status from public.reservations where id = $1', [seated.id])).rows[0].status).toBe('completed');
      expect((await c.query("select count(*)::int as n from public.rate_limits where key = 'vieja'")).rows[0].n).toBe(0);
    }));

  it('en la BD de pruebas no hay pg_cron: la migración no crea el job', () =>
    tx(async (c) => {
      expect((await c.query("select to_regnamespace('cron') as s")).rows[0].s).toBeNull();
    }));
});
