import { DPA_VERSION } from '@/lib/legal/dpa';
import { addDays, weekdayOf, zonedTimeToUtc } from '@/lib/reservations/time';
import {
  CUSTOMER_NOTES,
  DEMO_BOOKING_SETTINGS,
  DEMO_CARTA_NAMES,
  DEMO_DAILY_MENU,
  DEMO_DESCRIPTIONS,
  DEMO_DISHES,
  DEMO_GALLERY,
  DEMO_LOCALES,
  DEMO_OPEN_WEEKDAYS,
  DEMO_RESTAURANT,
  DEMO_SECTIONS,
  DEMO_SERVICES,
  DEMO_SLUG,
  DEMO_TABLES,
  DEMO_TIMEZONE,
  DEMO_ZONES,
  FIRST_NAMES,
  LAST_NAMES,
  RESERVATION_NOTES,
  type DemoText,
} from './content';
import { createRng, idFactory, seedFor, type Rng } from './rng';

/**
 * Datos del restaurante de demostración para un día: el JSON que recibe public.reset_demo_restaurant (con los
 * nombres de columna de la BD) y las fotos que hay que subir antes. Puro y determinista: misma fecha y mismo id,
 * mismos datos.
 */

export const PAST_DAYS = 56;
export const FUTURE_DAYS = 14;
const MINUTE = 60_000;

type Status = 'pending' | 'confirmed' | 'completed' | 'cancelled_customer' | 'cancelled_restaurant' | 'rejected' | 'no_show';
type Source = 'online' | 'phone' | 'walk_in';
type I18n = DemoText | Record<string, never>;

export type DemoPhoto = { file: string; path: string };

export type DemoData = {
  restaurant: {
    id: string; slug: string; name: string; timezone: string; default_locale: string; enabled_locales: string[];
    cuisine: string; price_range: number; address_line: string; postal_code: string; city: string; phone: string;
    contact_email: string; website: null; instagram: null; facebook: null; tiktok: null; accent_color: string;
    logo_path: string; cover_path: string; legal_name: string; tax_id: string; menu_unavailable_mode: 'strike';
    dpa_version: string;
  };
  translations: { locale: string; description: string }[];
  photos: { id: string; path: string; position: number }[];
  services: { id: string; name: string; weekday: number; start_minute: number; end_minute: number; last_booking_minute: null; slot_interval_min: 15 }[];
  booking_settings: typeof DEMO_BOOKING_SETTINGS;
  zones: { id: string; name: string; position: number }[];
  tables: { id: string; zone_id: string; name: string; min_capacity: number; max_capacity: number; online_bookable: boolean; active: true; position: number }[];
  menus: {
    id: string; kind: 'carta' | 'daily'; names: DemoText; position: number; active: true; price_cents: number | null;
    includes: I18n; weekdays: number[] | null; start_minute: number | null; end_minute: number | null; date_from: null; date_to: null;
  }[];
  sections: { id: string; menu_id: string; names: DemoText; position: number }[];
  dishes: { id: string; names: DemoText; descriptions: DemoText; photo_path: string | null; allergens: string[]; tags: string[]; unavailable: boolean }[];
  dish_prices: { id: string; dish_id: string; kind: 'fixed' | 'market'; price_cents: number | null; labels: I18n; position: number }[];
  menu_items: { id: string; section_id: string; menu_id: string; dish_id: string | null; inline_names: DemoText | null; inline_allergens: string[]; position: number }[];
  customers: {
    id: string; name: string; phone: string | null; email: string | null; notes: string | null; tags: string[];
    marketing_opt_in: boolean; marketing_opt_in_at: string | null; created_at: string;
  }[];
  reservations: {
    id: string; customer_id: string | null; party_size: number; starts_at: string; ends_at: string; status: Status;
    status_changed_at: string | null; source: Source; notes: string | null; locale: 'es' | 'en' | 'fr';
    privacy_accepted_at: string | null; created_at: string;
  }[];
  reservation_tables: { reservation_id: string; table_id: string }[];
  menu_views: { menu_id: string; day: string; views: number }[];
};

export type DemoBundle = { data: DemoData; photos: DemoPhoto[] };

const LOGO_FILE = 'logo.webp';
const COVER_FILE = 'portada.webp';
const galleryFile = (key: string) => `${key}.webp`;
const dishFile = (key: string) => `plato-${key}.webp`;

/** Los archivos que tiene que haber en src/lib/demo/assets/ (los usa la Tarea 5 y el reinicio). */
export function demoAssetFiles(): string[] {
  return [LOGO_FILE, COVER_FILE, ...DEMO_GALLERY.map(galleryFile), ...DEMO_DISHES.filter((d) => d.photo).map((d) => dishFile(d.key))];
}

/** Reservas por servicio según el día de la semana: [comida, cena]. El lunes (1) cierra. */
const LOAD: Readonly<Record<number, readonly [number, number]>> = {
  2: [5, 6],
  3: [5, 6],
  4: [6, 8],
  5: [7, 12],
  6: [10, 13],
  7: [11, 5],
};
/** Primera y última hora de entrada de cada servicio (cada 15 minutos). */
const ENTRY: Readonly<Record<string, readonly [number, number]>> = { Comida: [780, 900], Cena: [1230, 1380] };
const WITHOUT_TABLE: readonly Status[] = ['cancelled_customer', 'cancelled_restaurant', 'rejected'];

function durationFor(party: number): number {
  return party <= 2 ? 75 : party >= 5 ? 120 : 90;
}

function pickStatus(rng: Rng, past: boolean, source: Source): Status {
  if (source === 'walk_in') return 'completed';
  if (past) {
    const s = rng.weighted<Status>([['completed', 80], ['no_show', 5], ['cancelled_customer', 9], ['cancelled_restaurant', 3], ['rejected', 3]]);
    return s === 'rejected' && source !== 'online' ? 'completed' : s;
  }
  const s = rng.weighted<Status>([['confirmed', 85], ['pending', 7], ['cancelled_customer', 8]]);
  return s === 'pending' && source !== 'online' ? 'confirmed' : s;
}

/** Antelación con la que se apuntó la reserva, en minutos. */
function leadMinutes(rng: Rng): number {
  const bucket = rng.weighted([['hours', 20], ['days', 40], ['week', 30], ['month', 10]] as const);
  if (bucket === 'hours') return rng.int(60, 360);
  if (bucket === 'days') return rng.int(1, 3) * 1440 + rng.int(0, 600);
  if (bucket === 'week') return rng.int(4, 14) * 1440 + rng.int(0, 600);
  return rng.int(15, 30) * 1440 + rng.int(0, 600);
}

/** 'Álvaro' → 'alvaro'. */
function ascii(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function generateDemo({ today, restaurantId }: { today: string; restaurantId: string }): DemoBundle {
  const rng = createRng(seedFor(today));
  const nextId = idFactory(restaurantId);
  const iso = (ms: number) => new Date(ms).toISOString();
  // «Ahora» de la demo: las 09:00 del día del reinicio en Madrid.
  const nowMs = zonedTimeToUtc(today, 9 * 60, DEMO_TIMEZONE);
  const photos: DemoPhoto[] = [];
  const photo = (file: string, path: string) => {
    photos.push({ file, path });
    return path;
  };

  const R = DEMO_RESTAURANT;
  const restaurant: DemoData['restaurant'] = {
    id: restaurantId,
    slug: DEMO_SLUG,
    name: R.name,
    timezone: DEMO_TIMEZONE,
    default_locale: 'es',
    enabled_locales: [...DEMO_LOCALES],
    cuisine: R.cuisine,
    price_range: R.priceRange,
    address_line: R.addressLine,
    postal_code: R.postalCode,
    city: R.city,
    phone: R.phone,
    contact_email: R.contactEmail,
    website: null,
    instagram: null,
    facebook: null,
    tiktok: null,
    accent_color: R.accentColor,
    logo_path: photo(LOGO_FILE, `${restaurantId}/logo-casa-candela.webp`),
    cover_path: photo(COVER_FILE, `${restaurantId}/cover-casa-candela.webp`),
    legal_name: R.legalName,
    tax_id: R.taxId,
    menu_unavailable_mode: 'strike',
    dpa_version: DPA_VERSION,
  };
  const translations = DEMO_LOCALES.map((locale) => ({ locale, description: DEMO_DESCRIPTIONS[locale] }));
  const gallery = DEMO_GALLERY.map((key, position) => ({
    id: nextId(),
    path: photo(galleryFile(key), `${restaurantId}/gallery/${key}.webp`),
    position,
  }));
  const services = DEMO_OPEN_WEEKDAYS.flatMap((weekday) =>
    DEMO_SERVICES.map((s) => ({
      id: nextId(),
      name: s.name,
      weekday,
      start_minute: s.startMinute,
      end_minute: s.endMinute,
      last_booking_minute: null,
      slot_interval_min: 15 as const,
    })),
  );
  const zoneIds = new Map(DEMO_ZONES.map((z) => [z.key, nextId()]));
  const zones = DEMO_ZONES.map((z, position) => ({ id: zoneIds.get(z.key)!, name: z.name, position }));
  const tables = DEMO_TABLES.map((tb, position) => ({
    id: nextId(),
    zone_id: zoneIds.get(tb.zone)!,
    name: tb.name,
    min_capacity: tb.min,
    max_capacity: tb.max,
    online_bookable: tb.onlineBookable,
    active: true as const,
    position,
  }));

  // Carta y menú del día ---------------------------------------------------------------------------------------
  const cartaId = nextId();
  const dailyId = nextId();
  const menus: DemoData['menus'] = [
    { id: cartaId, kind: 'carta', names: DEMO_CARTA_NAMES, position: 0, active: true, price_cents: null, includes: {}, weekdays: null, start_minute: null, end_minute: null, date_from: null, date_to: null },
    {
      id: dailyId, kind: 'daily', names: DEMO_DAILY_MENU.names, position: 1, active: true, price_cents: DEMO_DAILY_MENU.priceCents,
      includes: DEMO_DAILY_MENU.includes, weekdays: [...DEMO_DAILY_MENU.weekdays], start_minute: DEMO_DAILY_MENU.startMinute,
      end_minute: DEMO_DAILY_MENU.endMinute, date_from: null, date_to: null,
    },
  ];
  const sections: DemoData['sections'] = [];
  const dishes: DemoData['dishes'] = [];
  const dishPrices: DemoData['dish_prices'] = [];
  const items: DemoData['menu_items'] = [];
  DEMO_SECTIONS.forEach((s, sectionPos) => {
    const sectionId = nextId();
    sections.push({ id: sectionId, menu_id: cartaId, names: s.names, position: sectionPos });
    DEMO_DISHES.filter((d) => d.section === s.key).forEach((d, itemPos) => {
      const dishId = nextId();
      dishes.push({
        id: dishId,
        names: d.names,
        descriptions: d.descriptions,
        photo_path: d.photo ? photo(dishFile(d.key), `${restaurantId}/dishes/${d.key}.webp`) : null,
        allergens: [...d.allergens],
        tags: [...d.tags],
        unavailable: d.unavailable ?? false,
      });
      d.prices.forEach((p, pricePos) =>
        dishPrices.push({ id: nextId(), dish_id: dishId, kind: p.kind, price_cents: p.cents, labels: p.labels ?? {}, position: pricePos }),
      );
      items.push({ id: nextId(), section_id: sectionId, menu_id: cartaId, dish_id: dishId, inline_names: null, inline_allergens: [], position: itemPos });
    });
  });
  DEMO_DAILY_MENU.sections.forEach((s, sectionPos) => {
    const sectionId = nextId();
    sections.push({ id: sectionId, menu_id: dailyId, names: s.names, position: sectionPos });
    s.items.forEach((it, itemPos) =>
      items.push({ id: nextId(), section_id: sectionId, menu_id: dailyId, dish_id: null, inline_names: it.names, inline_allergens: [...it.allergens], position: itemPos }),
    );
  });

  // Clientes (sin azar: el cliente i siempre es el mismo) --------------------------------------------------------
  const customers: DemoData['customers'] = Array.from({ length: 60 }, (_, i) => {
    const first = FIRST_NAMES[i % 30];
    const last = LAST_NAMES[(i * 7) % 30];
    const last2 = LAST_NAMES[(i * 11 + 3) % 30];
    return {
      id: nextId(),
      name: `${first} ${last} ${last2}`,
      // Sin móvil 1 de cada 10 (los que acaban en 5, que sí tienen email); con email 7 de cada 10.
      phone: i % 10 === 5 ? null : `+346${String(10_000_000 + i * 1237).padStart(8, '0')}`,
      email: i % 10 < 7 ? `${ascii(first)}.${ascii(last)}${i}@casa-candela.invalid` : null,
      notes: CUSTOMER_NOTES[i] ?? null,
      tags: i < 4 ? ['vip'] : i < 14 ? ['regular'] : i === 59 ? ['problem'] : [],
      marketing_opt_in: i % 4 === 0,
      marketing_opt_in_at: null,
      created_at: '',
    };
  });
  const favourites = customers.slice(0, 14);

  // Reservas ---------------------------------------------------------------------------------------------------
  const reservations: DemoData['reservations'] = [];
  const reservationTables: DemoData['reservation_tables'] = [];
  const busy = new Map<string, [number, number][]>(tables.map((t) => [t.id, []]));
  const bySize = [...tables].sort((a, b) => a.max_capacity - b.max_capacity || a.position - b.position);
  const freeTable = (party: number, online: boolean, start: number, end: number) =>
    bySize.find(
      (t) =>
        party >= t.min_capacity &&
        party <= t.max_capacity &&
        (!online || t.online_bookable) &&
        busy.get(t.id)!.every(([s, e]) => end <= s || start >= e),
    );
  const firstCreated = new Map<string, number>();

  for (let d = -PAST_DAYS; d < FUTURE_DAYS; d++) {
    const date = addDays(today, d);
    const load = LOAD[weekdayOf(date)];
    if (!load) continue;
    DEMO_SERVICES.forEach((service, si) => {
      const [firstEntry, lastEntry] = ENTRY[service.name];
      const count = Math.max(1, load[si] + rng.int(-2, 2));
      for (let n = 0; n < count; n++) {
        const past = d < 0;
        const source: Source = past
          ? rng.weighted<Source>([['online', 45], ['phone', 45], ['walk_in', 10]])
          : rng.weighted<Source>([['online', 55], ['phone', 45]]);
        const status = pickStatus(rng, past, source);
        const party = rng.weighted([[1, 3], [2, 45], [3, 10], [4, 28], [5, 7], [6, 7]] as const);
        const minute = firstEntry + 15 * rng.int(0, (lastEntry - firstEntry) / 15);
        const startMs = zonedTimeToUtc(date, minute, DEMO_TIMEZONE);
        const endMs = startMs + durationFor(party) * MINUTE;
        let tableId: string | null = null;
        if (!WITHOUT_TABLE.includes(status)) {
          const table = freeTable(party, source === 'online', startMs, endMs);
          if (!table) continue; // Lleno: esa reserva no entra.
          tableId = table.id;
          busy.get(table.id)!.push([startMs, endMs]);
        }
        const customer = source === 'walk_in' ? null : rng.chance(0.4) ? rng.pick(favourites) : rng.pick(customers);
        const createdMs = source === 'walk_in' ? startMs : Math.min(startMs - leadMinutes(rng) * MINUTE, nowMs - rng.int(1, 120) * MINUTE);
        const changedMs =
          status === 'completed'
            ? endMs
            : status === 'no_show'
              ? startMs + 30 * MINUTE
              : WITHOUT_TABLE.includes(status)
                ? createdMs + Math.floor((Math.min(startMs, nowMs) - createdMs) * rng.next())
                : null;
        const locale = source === 'online' ? rng.weighted([['es', 80], ['en', 12], ['fr', 8]] as const) : 'es';
        const id = nextId();
        reservations.push({
          id,
          customer_id: customer?.id ?? null,
          party_size: party,
          starts_at: iso(startMs),
          ends_at: iso(endMs),
          status,
          status_changed_at: changedMs === null ? null : iso(changedMs),
          source,
          notes: rng.chance(0.08) ? rng.pick(RESERVATION_NOTES) : null,
          locale,
          privacy_accepted_at: source === 'online' ? iso(createdMs) : null,
          created_at: iso(createdMs),
        });
        if (tableId) reservationTables.push({ reservation_id: id, table_id: tableId });
        if (customer) firstCreated.set(customer.id, Math.min(firstCreated.get(customer.id) ?? Infinity, createdMs));
      }
    });
  }

  // Alta del cliente = su primera reserva (o hace 90 días si no tiene ninguna).
  for (const c of customers) {
    c.created_at = iso(firstCreated.get(c.id) ?? nowMs - 90 * 1440 * MINUTE);
    c.marketing_opt_in_at = c.marketing_opt_in ? c.created_at : null;
  }

  // Visitas a la carta de las 8 semanas anteriores (más el fin de semana) --------------------------------------
  const dailyDays: readonly number[] = DEMO_DAILY_MENU.weekdays;
  const menuViews: DemoData['menu_views'] = [];
  for (let d = PAST_DAYS; d >= 1; d--) {
    const day = addDays(today, -d);
    const weekday = weekdayOf(day);
    const base = weekday >= 5 ? 40 : weekday === 1 ? 12 : 22;
    menuViews.push({ menu_id: cartaId, day, views: Math.max(1, Math.round(base * (0.75 + rng.next() * 0.5))) });
    if (dailyDays.includes(weekday)) menuViews.push({ menu_id: dailyId, day, views: rng.int(8, 16) });
  }

  return {
    data: {
      restaurant,
      translations,
      photos: gallery,
      services,
      booking_settings: DEMO_BOOKING_SETTINGS,
      zones,
      tables,
      menus,
      sections,
      dishes,
      dish_prices: dishPrices,
      menu_items: items,
      customers,
      reservations,
      reservation_tables: reservationTables,
      menu_views: menuViews,
    },
    photos,
  };
}
