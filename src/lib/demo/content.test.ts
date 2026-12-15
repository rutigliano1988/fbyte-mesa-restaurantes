import { describe, expect, it } from 'vitest';
import { ALLERGENS, tagAllergenConflict } from '@/lib/menu/codes';
import {
  DEMO_BOOKING_SETTINGS,
  DEMO_DAILY_MENU,
  DEMO_DISHES,
  DEMO_GALLERY,
  DEMO_LOCALES,
  DEMO_OPEN_WEEKDAYS,
  DEMO_RESTAURANT,
  DEMO_SECTIONS,
  DEMO_SERVICES,
  DEMO_TABLES,
  FIRST_NAMES,
  LAST_NAMES,
  type DemoText,
} from './content';

const filled = (t: DemoText, max: number) => DEMO_LOCALES.every((l) => t[l].trim().length >= 1 && t[l].length <= max);

describe('contenido de Casa Candela', () => {
  it('la ficha pasa las restricciones de la BD y su email no se puede entregar', () => {
    expect(DEMO_RESTAURANT.taxId).toMatch(/^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$/);
    expect(DEMO_RESTAURANT.postalCode).toMatch(/^(0[1-9]|[1-4][0-9]|5[0-2])[0-9]{3}$/);
    expect(DEMO_RESTAURANT.phone).toMatch(/^\+?[0-9]{9,15}$/);
    expect(DEMO_RESTAURANT.accentColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(DEMO_RESTAURANT.contactEmail.endsWith('@casa-candela.invalid')).toBe(true);
    expect(DEMO_BOOKING_SETTINGS.notify_restaurant).toBe(false);
  });

  it('horario: martes a domingo, comida 13:00–16:00 y cena 20:30–00:30', () => {
    expect(DEMO_OPEN_WEEKDAYS).toEqual([2, 3, 4, 5, 6, 7]);
    expect(DEMO_SERVICES).toEqual([
      { name: 'Comida', startMinute: 780, endMinute: 960 },
      { name: 'Cena', startMinute: 1230, endMinute: 1470 },
    ]);
  });

  it('14 mesas activas con nombres únicos; S10 y T4 no se reservan online', () => {
    expect(DEMO_TABLES).toHaveLength(14);
    expect(new Set(DEMO_TABLES.map((t) => t.name)).size).toBe(14);
    expect(DEMO_TABLES.filter((t) => !t.onlineBookable).map((t) => t.name)).toEqual(['S10', 'T4']);
    expect(DEMO_TABLES.every((t) => t.min >= 1 && t.min <= t.max && t.max <= 50)).toBe(true);
  });

  it('26 platos en 4 secciones (7, 6, 7, 6), con claves únicas que valen para la ruta de su foto', () => {
    expect(DEMO_DISHES).toHaveLength(26);
    expect(DEMO_SECTIONS.map((s) => DEMO_DISHES.filter((d) => d.section === s.key).length)).toEqual([7, 6, 7, 6]);
    expect(new Set(DEMO_DISHES.map((d) => d.key)).size).toBe(26);
    expect(DEMO_DISHES.every((d) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.key))).toBe(true);
  });

  it('salen los 14 alérgenos y ninguna etiqueta contradice los alérgenos', () => {
    const used = new Set(DEMO_DISHES.flatMap((d) => d.allergens));
    expect([...used].sort()).toEqual([...ALLERGENS].sort());
    expect(DEMO_DISHES.filter((d) => tagAllergenConflict(d.tags, d.allergens) !== null)).toEqual([]);
  });

  it('textos en castellano, inglés y francés, dentro de los límites de la BD', () => {
    expect(DEMO_SECTIONS.every((s) => filled(s.names, 60))).toBe(true);
    expect(DEMO_DISHES.every((d) => filled(d.names, 120) && filled(d.descriptions, 500))).toBe(true);
    expect(DEMO_DISHES.flatMap((d) => d.prices).every((p) => !p.labels || filled(p.labels, 40))).toBe(true);
  });

  it('precios: de 1 a 4 por plato y «según mercado» va solo; un plato agotado y 10 con foto', () => {
    for (const d of DEMO_DISHES) {
      expect(d.prices.length, d.key).toBeGreaterThanOrEqual(1);
      expect(d.prices.length, d.key).toBeLessThanOrEqual(4);
      if (d.prices.some((p) => p.kind === 'market')) expect(d.prices, d.key).toHaveLength(1);
      expect(d.prices.every((p) => (p.kind === 'market' ? p.cents === null : Number.isInteger(p.cents) && (p.cents ?? 0) > 0))).toBe(true);
    }
    expect(DEMO_DISHES.filter((d) => d.unavailable).map((d) => d.key)).toEqual(['albondigas']);
    expect(DEMO_DISHES.filter((d) => d.photo)).toHaveLength(10);
  });

  it('menú del día de martes a viernes a mediodía, 14,50 €, con primeros, segundos y postre escritos a mano', () => {
    expect(DEMO_DAILY_MENU.weekdays).toEqual([2, 3, 4, 5]);
    expect(DEMO_DAILY_MENU.priceCents).toBe(1450);
    expect([DEMO_DAILY_MENU.startMinute, DEMO_DAILY_MENU.endMinute]).toEqual([780, 960]);
    expect(filled(DEMO_DAILY_MENU.includes, 300)).toBe(true);
    expect(DEMO_DAILY_MENU.sections.map((s) => s.items.length)).toEqual([3, 3, 2]);
    const allergens = new Set<string>(ALLERGENS);
    expect(DEMO_DAILY_MENU.sections.flatMap((s) => s.items).every((i) => filled(i.names, 120) && i.allergens.every((a) => allergens.has(a)))).toBe(true);
  });

  it('galería de 5 fotos y listas de 30 nombres y 30 apellidos sin repetir', () => {
    expect(DEMO_GALLERY).toHaveLength(5);
    expect(new Set(FIRST_NAMES).size).toBe(30);
    expect(new Set(LAST_NAMES).size).toBe(30);
  });
});
