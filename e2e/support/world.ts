import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DPA_VERSION } from '@/lib/legal/dpa';
import { zonedTimeToUtc } from '@/lib/reservations/time';
import { e2eEnv } from './env';

const TZ = 'Europe/Madrid';

export type World = {
  prefix: string;
  slug: string;
  restaurantId: string;
  dishId: string;
  admin: { id: string; email: string; password: string };
  db: SupabaseClient;
  /** Reserva online hecha con la misma función que usa la web; devuelve su id y el token del enlace (como el email). */
  createOnlineReservation(input: { date: string; minute: number; party: number }): Promise<{ id: string; token: string }>;
  reservations(): Promise<Record<string, unknown>[]>;
  cleanup(): Promise<void>;
};

/** 'e2e-' + 8 letras: el slug del restaurante y el principio de los emails de sus usuarios. */
function randomPrefix(): string {
  return `e2e-${[...randomBytes(8)].map((b) => 'abcdefghijklmnopqrstuvwxyz'[b % 26]).join('')}`;
}

/** Fecha de Madrid dentro de `daysAhead` días (AAAA-MM-DD). */
export function madridDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function must<T>(label: string, res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`${label}: ${res.error.message}`);
  return res.data;
}

/**
 * Restaurante publicado `e2e-<8 letras>` con horario todos los días (comida 13:00–16:00 y cena 20:00–23:30), una
 * zona con 6 mesas, una carta con «Croquetas E2E» a 8,50 € y su administrador con contraseña.
 */
export async function createWorld(opts: { adminIsPlatformAdmin?: boolean } = {}): Promise<World> {
  const env = e2eEnv();
  const db = createClient(env.supabaseUrl, env.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const prefix = randomPrefix();
  const admin = { id: '', email: `${prefix}-admin@example.com`, password: `${prefix}-Clave-larga-1` };
  const created = await db.auth.admin.createUser({
    email: admin.email,
    password: admin.password,
    email_confirm: true,
    user_metadata: { full_name: 'Administración E2E' },
  });
  if (created.error || !created.data.user) throw new Error(`createUser: ${created.error?.message}`);
  admin.id = created.data.user.id;
  if (opts.adminIsPlatformAdmin) must('profiles', await db.from('profiles').update({ is_platform_admin: true }).eq('user_id', admin.id));

  const restaurantId = randomUUID();
  const now = new Date().toISOString();
  must(
    'restaurants',
    await db.from('restaurants').insert({
      id: restaurantId,
      slug: prefix,
      name: `Restaurante ${prefix}`,
      status: 'active',
      timezone: TZ,
      default_locale: 'es',
      enabled_locales: ['es'],
      address_line: 'Calle Mayor 1',
      postal_code: '28013',
      city: 'Madrid',
      phone: '910000000',
      contact_email: `${prefix}-local@example.com`,
      legal_name: 'Restaurante E2E SL',
      tax_id: 'B12345674',
      published_at: now,
      dpa_accepted_at: now,
      dpa_accepted_by: admin.id,
      dpa_version: DPA_VERSION,
    }),
  );
  must('restaurant_members', await db.from('restaurant_members').insert({ restaurant_id: restaurantId, user_id: admin.id, role: 'admin' }));
  must(
    'services',
    await db.from('services').insert(
      [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [
        { restaurant_id: restaurantId, name: 'Comida', weekday, start_minute: 780, end_minute: 960 },
        { restaurant_id: restaurantId, name: 'Cena', weekday, start_minute: 1200, end_minute: 1410 },
      ]),
    ),
  );
  const zoneId = randomUUID();
  must('zones', await db.from('zones').insert({ id: zoneId, restaurant_id: restaurantId, name: 'Sala', position: 0 }));
  must(
    'tables',
    await db.from('tables').insert(
      [1, 2, 3, 4, 5, 6].map((n) => ({
        restaurant_id: restaurantId,
        zone_id: zoneId,
        name: `M${n}`,
        min_capacity: 1,
        max_capacity: 4,
        online_bookable: true,
        active: true,
        position: n,
      })),
    ),
  );
  const menuId = randomUUID();
  const sectionId = randomUUID();
  const dishId = randomUUID();
  must('menus', await db.from('menus').insert({ id: menuId, restaurant_id: restaurantId, kind: 'carta', names: { es: 'Carta' }, position: 0, active: true }));
  must('menu_sections', await db.from('menu_sections').insert({ id: sectionId, restaurant_id: restaurantId, menu_id: menuId, names: { es: 'Tapas' }, position: 0 }));
  must('dishes', await db.from('dishes').insert({ id: dishId, restaurant_id: restaurantId, names: { es: 'Croquetas E2E' }, allergens: ['gluten', 'milk'] }));
  must('dish_prices', await db.from('dish_prices').insert({ restaurant_id: restaurantId, dish_id: dishId, kind: 'fixed', price_cents: 850, position: 0 }));
  must('menu_items', await db.from('menu_items').insert({ restaurant_id: restaurantId, section_id: sectionId, dish_id: dishId, position: 0 }));

  return {
    prefix,
    slug: prefix,
    restaurantId,
    dishId,
    admin,
    db,
    async createOnlineReservation({ date, minute, party }) {
      const id = randomUUID();
      const token = createHmac('sha256', env.manageTokenSecret).update(`reservation:${id}`).digest('base64url');
      must(
        'create_public_reservation',
        await db.rpc('create_public_reservation', {
          p_slug: prefix,
          p_id: id,
          p_token_hash: createHash('sha256').update(token).digest('hex'),
          p_party: party,
          p_starts_at: new Date(zonedTimeToUtc(date, minute, TZ)).toISOString(),
          p_zone_id: null,
          p_name: 'Marta E2E',
          p_email: `${prefix}-cliente@example.com`,
          p_phone: '+34600111222',
          p_notes: null,
          p_locale: 'es',
          p_marketing_opt_in: false,
        }),
      );
      return { id, token };
    },
    async reservations() {
      return (must('reservations', await db.from('reservations').select('*').eq('restaurant_id', restaurantId).order('created_at')) ?? []) as Record<string, unknown>[];
    },
    async cleanup() {
      // Primero el restaurante (en cascada: miembros, reservas, carta…), luego los usuarios de este prefijo.
      await db.from('restaurants').delete().eq('id', restaurantId);
      for (let page = 1; ; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw new Error(`listUsers: ${error.message}`);
        for (const u of data.users) if (u.email?.startsWith(`${prefix}-`)) await db.auth.admin.deleteUser(u.id);
        if (data.users.length < 200) break;
      }
    },
  };
}
