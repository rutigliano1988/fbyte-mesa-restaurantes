import { describe, expect, it } from 'vitest';
import { DPA_VERSION } from '@/lib/legal/dpa';
import { addDays, localParts, weekdayOf } from '@/lib/reservations/time';
import { DEMO_TIMEZONE } from './content';
import { demoAssetFiles, generateDemo } from './generate';

// Martes 10/11/2026: las 8 semanas anteriores incluyen el cambio de hora del 25/10/2026.
const TODAY = '2026-11-10';
const ID = '3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bundle = generateDemo({ today: TODAY, restaurantId: ID });
const { data } = bundle;
const local = (iso: string) => localParts(Date.parse(iso), DEMO_TIMEZONE);
const PAST_STATUSES = ['completed', 'no_show', 'cancelled_customer', 'cancelled_restaurant', 'rejected'];
const FUTURE_STATUSES = ['confirmed', 'pending', 'cancelled_customer'];
const WITHOUT_TABLE = ['cancelled_customer', 'cancelled_restaurant', 'rejected'];

describe('generador de la demo', () => {
  it('es determinista: misma fecha e id, mismos datos; otra fecha, otras reservas', () => {
    expect(generateDemo({ today: TODAY, restaurantId: ID })).toEqual(bundle);
    expect(generateDemo({ today: '2026-11-11', restaurantId: ID }).data.reservations).not.toEqual(data.reservations);
  });

  it('ids únicos con forma de UUID; el del restaurante es el que se pasa', () => {
    const ids = [
      data.restaurant.id,
      ...[data.photos, data.services, data.zones, data.tables, data.menus, data.sections, data.dishes, data.dish_prices, data.menu_items, data.customers, data.reservations]
        .flat()
        .map((x) => x.id),
    ];
    expect(data.restaurant.id).toBe(ID);
    expect(ids.every((id) => UUID.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ficha: slug demo, Madrid, castellano, inglés y francés, contrato vigente y descripciones', () => {
    expect(data.restaurant).toMatchObject({
      slug: 'demo',
      timezone: 'Europe/Madrid',
      default_locale: 'es',
      enabled_locales: ['es', 'en', 'fr'],
      dpa_version: DPA_VERSION,
      logo_path: `${ID}/logo-casa-candela.webp`,
      cover_path: `${ID}/cover-casa-candela.webp`,
    });
    expect(data.translations.map((t) => t.locale)).toEqual(['es', 'en', 'fr']);
    expect(data.booking_settings.notify_restaurant).toBe(false);
  });

  it('fotos: todas en la carpeta del restaurante, con el formato de la BD, y sus archivos son los de la lista', () => {
    const paths = bundle.photos.map((p) => p.path);
    expect(paths).toHaveLength(17);
    expect(paths.every((p) => new RegExp(`^${ID}/((logo|cover)-[a-z0-9-]+|gallery/[a-z0-9-]+|dishes/[a-z0-9-]+)\\.webp$`).test(p))).toBe(true);
    expect(bundle.photos.map((p) => p.file).sort()).toEqual(demoAssetFiles().sort());
    expect(data.photos.map((p) => p.path)).toEqual(paths.filter((p) => p.includes('/gallery/')));
    const dishPhotos = data.dishes.flatMap((d) => (d.photo_path ? [d.photo_path] : []));
    expect(dishPhotos).toHaveLength(10);
    expect(dishPhotos.every((p) => paths.includes(p))).toBe(true);
  });

  it('horario y mesas: comida y cena de martes a domingo; 14 mesas en Sala y Terraza', () => {
    expect(data.services).toHaveLength(12);
    expect(new Set(data.services.map((s) => s.weekday))).toEqual(new Set([2, 3, 4, 5, 6, 7]));
    expect(data.zones.map((z) => z.name)).toEqual(['Sala', 'Terraza']);
    expect(data.tables).toHaveLength(14);
    expect(data.tables.every((t) => data.zones.some((z) => z.id === t.zone_id))).toBe(true);
  });

  it('carta con 26 platos y menú del día con 8 platos escritos a mano', () => {
    const [carta, daily] = data.menus;
    expect([carta.kind, daily.kind]).toEqual(['carta', 'daily']);
    expect(data.menu_items.filter((i) => i.menu_id === carta.id && i.dish_id !== null)).toHaveLength(26);
    expect(data.menu_items.filter((i) => i.menu_id === daily.id && i.inline_names !== null)).toHaveLength(8);
    expect(data.menu_items.every((i) => data.sections.some((s) => s.id === i.section_id && s.menu_id === i.menu_id))).toBe(true);
    expect(data.dish_prices.every((p) => data.dishes.some((d) => d.id === p.dish_id))).toBe(true);
  });

  it('reservas solo en servicios abiertos, cada 15 minutos, entre 8 semanas antes y 2 después', () => {
    const first = addDays(TODAY, -56);
    const last = addDays(TODAY, 13);
    for (const r of data.reservations) {
      const { date, minute } = local(r.starts_at);
      expect(weekdayOf(date), r.starts_at).not.toBe(1);
      expect((minute >= 780 && minute <= 900) || (minute >= 1230 && minute <= 1380), r.starts_at).toBe(true);
      expect(minute % 15).toBe(0);
      expect(date >= first && date <= last, r.starts_at).toBe(true);
      expect([75, 90, 120]).toContain((Date.parse(r.ends_at) - Date.parse(r.starts_at)) / 60_000);
    }
    expect(data.reservations.length).toBeGreaterThan(500);
    expect(data.reservations.length).toBeLessThan(1200);
  });

  it('nunca dos reservas a la vez en la misma mesa; las canceladas y rechazadas, sin mesa; la mesa cabe', () => {
    const byId = new Map(data.reservations.map((r) => [r.id, r]));
    const tables = new Map(data.tables.map((t) => [t.id, t]));
    const perTable = new Map<string, [number, number][]>();
    for (const rt of data.reservation_tables) {
      const r = byId.get(rt.reservation_id)!;
      const t = tables.get(rt.table_id)!;
      expect(WITHOUT_TABLE).not.toContain(r.status);
      expect(r.party_size >= t.min_capacity && r.party_size <= t.max_capacity).toBe(true);
      if (r.source === 'online') expect(t.online_bookable).toBe(true);
      perTable.set(t.id, [...(perTable.get(t.id) ?? []), [Date.parse(r.starts_at), Date.parse(r.ends_at)]]);
    }
    for (const spans of perTable.values()) {
      spans.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBeGreaterThanOrEqual(spans[i - 1][1]);
    }
    const withTable = new Set(data.reservation_tables.map((rt) => rt.reservation_id));
    expect(data.reservations.filter((r) => !WITHOUT_TABLE.includes(r.status)).every((r) => withTable.has(r.id))).toBe(true);
  });

  it('el pasado está terminado y el futuro por venir; salen todos los estados y los tres orígenes', () => {
    for (const r of data.reservations) {
      const past = local(r.starts_at).date < TODAY;
      expect(past ? PAST_STATUSES : FUTURE_STATUSES, `${r.starts_at} ${r.status}`).toContain(r.status);
      if (r.source === 'walk_in') expect([past, r.customer_id, r.status]).toEqual([true, null, 'completed']);
      if (r.status === 'pending' || r.status === 'rejected') expect(r.source).toBe('online');
    }
    expect(new Set(data.reservations.map((r) => r.status))).toEqual(new Set([...PAST_STATUSES, 'confirmed', 'pending']));
    expect(new Set(data.reservations.map((r) => r.source))).toEqual(new Set(['online', 'phone', 'walk_in']));
  });

  it('60 clientes sin emails entregables, con teléfonos y emails únicos y alguno con consentimiento', () => {
    const { customers } = data;
    expect(customers).toHaveLength(60);
    const emails = customers.flatMap((c) => (c.email ? [c.email] : []));
    const phones = customers.flatMap((c) => (c.phone ? [c.phone] : []));
    expect(emails.every((e) => e.endsWith('@casa-candela.invalid') && e === e.toLowerCase())).toBe(true);
    expect(new Set(emails).size).toBe(emails.length);
    expect(phones.every((p) => /^\+[1-9][0-9]{6,14}$/.test(p))).toBe(true);
    expect(new Set(phones).size).toBe(phones.length);
    expect(customers.every((c) => c.email !== null || c.phone !== null)).toBe(true);
    expect(customers.filter((c) => c.tags.includes('vip'))).toHaveLength(4);
    expect(customers.some((c) => c.marketing_opt_in && c.marketing_opt_in_at === c.created_at)).toBe(true);
  });

  it('cada reserva que no es walk-in tiene un cliente de la lista, dado de alta en su primera reserva', () => {
    const customers = new Map(data.customers.map((c) => [c.id, c]));
    for (const r of data.reservations.filter((x) => x.source !== 'walk_in')) {
      const c = customers.get(r.customer_id!);
      expect(c, r.id).toBeDefined();
      expect(Date.parse(c!.created_at)).toBeLessThanOrEqual(Date.parse(r.created_at));
    }
  });

  it('nada se crea después de las 09:00 de hoy ni después de empezar; online, con la privacidad aceptada', () => {
    const now = Date.parse('2026-11-10T08:00:00Z'); // 09:00 en Madrid
    for (const r of data.reservations) {
      expect(Date.parse(r.created_at)).toBeLessThanOrEqual(Math.min(now, Date.parse(r.starts_at)));
      if (r.status_changed_at) expect(Date.parse(r.status_changed_at)).toBeGreaterThanOrEqual(Date.parse(r.created_at));
      expect(r.privacy_accepted_at).toBe(r.source === 'online' ? r.created_at : null);
    }
  });

  it('visitas a la carta: las 56 jornadas anteriores (no hoy) y el menú del día solo de martes a viernes', () => {
    const [carta, daily] = data.menus;
    const cartaDays = data.menu_views.filter((v) => v.menu_id === carta.id).map((v) => v.day);
    expect(cartaDays).toHaveLength(56);
    expect(cartaDays[0]).toBe(addDays(TODAY, -56));
    expect(cartaDays.at(-1)).toBe(addDays(TODAY, -1));
    expect(data.menu_views.filter((v) => v.menu_id === daily.id).every((v) => [2, 3, 4, 5].includes(weekdayOf(v.day)))).toBe(true);
    expect(data.menu_views.every((v) => v.views > 0)).toBe(true);
  });
});
