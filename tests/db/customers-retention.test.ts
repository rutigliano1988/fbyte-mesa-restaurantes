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
} from './helpers';

afterAll(() => pool.end());

/**
 * Instante relativo al now() de la transacción (igual en toda ella): '3 years', '3 years 1 second'… Como texto de
 * PostgreSQL, con sus microsegundos (un Date de JS los perdería y movería el límite).
 */
async function ago(c: pg.PoolClient, interval: string): Promise<string> {
  return (await c.query('select (now() - $1::interval)::text as t', [interval])).rows[0].t as string;
}

async function anonymizeInactive(c: pg.PoolClient): Promise<number> {
  await asServiceRole(c);
  const n = (await c.query('select public.anonymize_inactive_customers() as n')).rows[0].n as number;
  await asSuperuser(c);
  return n;
}

async function isAnonymized(c: pg.PoolClient, id: string): Promise<boolean> {
  await asSuperuser(c);
  return (await c.query('select anonymized_at from public.customers where id = $1', [id])).rows[0].anonymized_at !== null;
}

describe('privilegios', () => {
  it('la anonimización automática, solo service_role; la hora diaria y la tarea horaria, nadie', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.anonymize_inactive_customers(timestamp with time zone)', { anon: false, authenticated: false, service_role: true }],
        ['public.is_daily_jobs_hour(timestamp with time zone)', { anon: false, authenticated: false, service_role: false }],
        ['public.run_hourly_jobs()', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));

  it('un usuario del panel no la puede lanzar', () =>
    tx(async (c) => {
      const { admin } = await customersSetup(c);
      await as(c, admin);
      await expectDbError(c, 'select public.anonymize_inactive_customers()', [], /permission denied/);
    }));
});

describe('anonymize_inactive_customers', () => {
  it('justo a los 3 años no; un segundo más, sí (por alta o por la última reserva); con reserva por delante, no', () =>
    tx(async (c) => {
      const { a, b } = await customersSetup(c);
      const exact = await insertCustomer(c, a, { name: 'Justo 3 años', phone: '+34600000001' });
      await patchCustomer(c, exact, { created_at: await ago(c, '3 years') });
      const older = await insertCustomer(c, a, { name: 'Sin reservas', phone: '+34600000002' });
      await patchCustomer(c, older, { created_at: await ago(c, '3 years 1 second') });
      const lastBooking = await insertCustomer(c, a, { name: 'Reservó justo hace 3 años', phone: '+34600000003' });
      await patchCustomer(c, lastBooking, { created_at: await ago(c, '5 years') });
      await insertReservation(c, a, { startsAt: await ago(c, '3 years'), status: 'completed', customerId: lastBooking });
      const oldBooking = await insertCustomer(c, a, { name: 'Reservó hace más', phone: '+34600000004' });
      await patchCustomer(c, oldBooking, { created_at: await ago(c, '5 years') });
      const oldReservation = await insertReservation(c, a, {
        startsAt: await ago(c, '3 years 1 second'),
        status: 'completed',
        source: 'online',
        customerId: oldBooking,
        notifyCustomer: true,
        tokenHash: fakeTokenHash(1),
        contactEmail: 'viejo@example.com',
      });
      const upcoming = await insertCustomer(c, a, { name: 'Vuelve el mes que viene', phone: '+34600000005' });
      await patchCustomer(c, upcoming, { created_at: await ago(c, '5 years') });
      await insertReservation(c, a, { startsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), customerId: upcoming });
      const otherRestaurant = await insertCustomer(c, b, { name: 'De B', phone: '+34600000006' });
      await patchCustomer(c, otherRestaurant, { created_at: await ago(c, '4 years') });

      expect(await anonymizeInactive(c)).toBe(3);
      for (const [id, expected] of [
        [exact, false],
        [older, true],
        [lastBooking, false],
        [oldBooking, true],
        [upcoming, false],
        [otherRestaurant, true],
      ] as const) {
        expect(await isAnonymized(c, id), id).toBe(expected);
      }
      // Lo mismo que «Borrar sus datos»: ficha y reservas sin datos personales.
      expect((await c.query('select name, phone from public.customers where id = $1', [oldBooking])).rows[0]).toEqual({
        name: 'Cliente anonimizado',
        phone: null,
      });
      expect((await c.query('select contact_email, manage_token_hash from public.reservations where id = $1', [oldReservation])).rows[0]).toEqual({
        contact_email: null,
        manage_token_hash: null,
      });
      // Anotado sin actor, uno por cliente y en su restaurante.
      expect((await auditEntries(c, a)).sort((x, y) => String(x.customer_id).localeCompare(String(y.customer_id)))).toEqual(
        [older, oldBooking].sort().map((id) => ({ customer_id: id, action: 'auto_anonymized', actor_id: null, rows: null })),
      );
      expect(await auditEntries(c, b)).toEqual([{ customer_id: otherRestaurant, action: 'auto_anonymized', actor_id: null, rows: null }]);
      // La segunda vez no hay nadie más (los ya anonimizados no cuentan).
      expect(await anonymizeInactive(c)).toBe(0);
      expect(await auditEntries(c, a)).toHaveLength(2);
    }));

  it('un cliente con una reserva en mesa no se anonimiza aunque sea antigua', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { created_at: await ago(c, '5 years') });
      await insertReservation(c, a, { startsAt: await ago(c, '4 years'), status: 'seated', customerId: id });
      expect(await anonymizeInactive(c)).toBe(0);
      expect(await isAnonymized(c, id)).toBe(false);
    }));

  it('borra del registro las entradas de más de 3 años (las de justo 3 años se quedan)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      const ins = "insert into public.customer_audit_log (restaurant_id, customer_id, action, actor_id, created_at) values ($1, $2, 'downloaded_data', $3, $4)";
      await c.query(ins, [a, id, admin.id, await ago(c, '3 years 1 second')]);
      await c.query(ins, [a, id, admin.id, await ago(c, '3 years')]);
      await c.query(ins, [a, id, admin.id, await ago(c, '1 day')]);
      await anonymizeInactive(c);
      const left = await c.query(
        `select created_at = now() - interval '3 years' as three_years, created_at = now() - interval '1 day' as yesterday
           from public.customer_audit_log where restaurant_id = $1 order by created_at`,
        [a],
      );
      expect(left.rows).toEqual([
        { three_years: true, yesterday: false },
        { three_years: false, yesterday: true },
      ]);
    }));
});

describe('una vez al día, en la tarea horaria', () => {
  it('la ejecución de las 03:07 de Madrid toca una sola vez cada día, también los días de cambio de hora', () =>
    tx(async (c) => {
      const { rows } = await c.query(`
        select (t at time zone 'Europe/Madrid')::date::text as day, count(*) filter (where public.is_daily_jobs_hour(t))::int as n,
               min(t) filter (where public.is_daily_jobs_hour(t)) as at
          from generate_series($1::timestamptz, $2::timestamptz, interval '1 hour') t
         group by 1 order by 1`, ['2026-03-27T00:07:00Z', '2026-03-31T21:07:00Z']);
      expect(rows.map((r) => [r.day, r.n, (r.at as Date).toISOString()])).toEqual([
        ['2026-03-27', 1, '2026-03-27T02:07:00.000Z'],
        ['2026-03-28', 1, '2026-03-28T02:07:00.000Z'],
        ['2026-03-29', 1, '2026-03-29T01:07:00.000Z'], // se adelanta la hora: de 02:00 a 03:00
        ['2026-03-30', 1, '2026-03-30T01:07:00.000Z'],
        ['2026-03-31', 1, '2026-03-31T01:07:00.000Z'],
      ]);
      const autumn = await c.query(`
        select (t at time zone 'Europe/Madrid')::date::text as day, count(*) filter (where public.is_daily_jobs_hour(t))::int as n,
               min(t) filter (where public.is_daily_jobs_hour(t)) as at
          from generate_series($1::timestamptz, $2::timestamptz, interval '1 hour') t
         group by 1 order by 1`, ['2026-10-23T22:07:00Z', '2026-10-26T22:07:00Z']);
      expect(autumn.rows.map((r) => [r.day, r.n, (r.at as Date).toISOString()])).toEqual([
        ['2026-10-24', 1, '2026-10-24T01:07:00.000Z'],
        ['2026-10-25', 1, '2026-10-25T02:07:00.000Z'], // se atrasa la hora: las 02:xx se repiten, las 03:xx no
        ['2026-10-26', 1, '2026-10-26T02:07:00.000Z'],
      ]);
    }));

  // La hora diaria se fija dentro de la transacción (se deshace con ella): así se prueba siempre, a la hora que sea.
  const setDailyHour = (c: pg.PoolClient, due: boolean) =>
    c.query(`create or replace function public.is_daily_jobs_hour(p_at timestamptz) returns boolean
             language sql stable set search_path = '' as $$ select ${due} $$`);

  it('run_hourly_jobs, en la hora diaria: anonimiza al inactivo, lo dice en su resumen y lo anota sin actor', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { created_at: await ago(c, '4 years') });
      await setDailyHour(c, true);
      const r = (await c.query('select public.run_hourly_jobs() as r')).rows[0].r;
      expect(r).toMatchObject({ reminders: 0, completed: 0, called: false, anonymized: 1 });
      expect(await isAnonymized(c, id)).toBe(true);
      expect(await auditEntries(c, a)).toEqual([{ customer_id: id, action: 'auto_anonymized', actor_id: null, rows: null }]);
    }));

  it('run_hourly_jobs, fuera de la hora diaria: «anonymized» es null y no se anonimiza a nadie', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { created_at: await ago(c, '4 years') });
      await setDailyHour(c, false);
      const r = (await c.query('select public.run_hourly_jobs() as r')).rows[0].r;
      expect(r).toMatchObject({ reminders: 0, completed: 0, called: false, anonymized: null });
      expect(await isAnonymized(c, id)).toBe(false);
      expect(await auditEntries(c, a)).toEqual([]);
    }));

  it('run_hourly_jobs: si la anonimización diaria falla, «anonymized» es null y lo demás se queda hecho', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { created_at: await ago(c, '4 years') });
      const seated = await insertReservation(c, a, { startsAt: await ago(c, '1 day'), status: 'seated', customerId: id });
      await c.query("insert into public.rate_limits (key, window_start, hits) values ('vieja', now() - interval '2 days', 3)");
      await setDailyHour(c, true);
      await c.query(`create or replace function public.anonymize_inactive_customers(p_now timestamptz default now()) returns integer
                     language plpgsql as $$ begin raise exception 'fallo simulado'; end $$`);
      const r = (await c.query('select public.run_hourly_jobs() as r')).rows[0].r;
      expect(r).toMatchObject({ completed: 1, purged: 1, called: false, anonymized: null });
      expect((await c.query('select status from public.reservations where id = $1', [seated])).rows[0].status).toBe('completed');
      expect(await isAnonymized(c, id)).toBe(false);
    }));
});
