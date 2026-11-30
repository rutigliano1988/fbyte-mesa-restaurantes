import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PUBLIC_ALL_TAG, publicRestaurantTag } from '@/lib/public/tags';

vi.mock('server-only', () => ({}));
const updateTag = vi.fn();
const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ updateTag: (t: string) => updateTag(t), revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('@/lib/auth/guards', () => ({ requirePermission: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

const R = '11111111-1111-4111-8111-111111111111';
const Z = '22222222-2222-4222-8222-222222222222';
const T = '33333333-3333-4333-8333-333333333333';
const SLUG = 'la-taberna';

/** Cliente de BD de pega: cualquier cadena termina bien y devuelve una fila (una zona, para «Sala» o el id). */
function chain(): unknown {
  const result = { data: [{ id: Z, restaurant_id: R }], error: null };
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'limit']) c[m] = () => c;
  c.single = async () => ({ data: { id: Z }, error: null });
  c.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return { from: () => c };
}

const { requirePermission } = await import('@/lib/auth/guards');
const { createClient } = await import('@/lib/supabase/server');
const actions = await import('./booking-settings');

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.append(k, v);
  return fd;
}

const tableForm = { restaurantId: R, tableId: T, zoneId: Z, name: 'T1', minCapacity: '1', maxCapacity: '4', position: '0', onlineBookable: 'on', active: 'on' };
const settingsForm = {
  restaurantId: R,
  defaultDuration: '90',
  minAdvanceMin: '60',
  maxAdvanceDays: '60',
  maxOnlineParty: '8',
  cancelLimitHours: '12',
  onlineEnabled: 'on',
  rule1_min: '1',
  rule1_max: '4',
  rule1_duration: '90',
};
const zoneForm = { restaurantId: R, zoneId: Z, name: 'Terraza', position: '1', confirm: 'on' };

beforeEach(() => {
  updateTag.mockReset();
  revalidatePath.mockReset();
  vi.mocked(requirePermission).mockResolvedValue({ restaurant: { id: R, slug: SLUG, status: 'active' } } as never);
  vi.mocked(createClient).mockResolvedValue(chain() as never);
});

describe('qué acciones de reservas invalidan la mini-web (el botón «Reservar» depende de ellas)', () => {
  const web: [string, () => Promise<{ error?: string; fieldErrors?: unknown }>][] = [
    ['saveBookingSettings', () => actions.saveBookingSettings({}, form(settingsForm))],
    ['createTable', () => actions.createTable({}, form(tableForm))],
    ['updateTable', () => actions.updateTable({}, form(tableForm))],
    ['deleteTable', () => actions.deleteTable({}, form({ ...tableForm, confirm: 'on' }))],
  ];

  it.each(web)('%s invalida la etiqueta de la mini-web y refresca el panel', async (_name, run) => {
    const result = await run();
    expect(result.error).toBeUndefined();
    expect(result.fieldErrors).toBeUndefined();
    expect(updateTag).toHaveBeenCalledWith(publicRestaurantTag(SLUG));
    expect(updateTag).not.toHaveBeenCalledWith(PUBLIC_ALL_TAG);
    expect(revalidatePath).toHaveBeenCalledWith('/panel/[restaurantId]', 'layout');
  });

  // Las zonas no cambian isBookingEnabled (solo mira ajustes y mesas activas online; borrar una zona con mesas lo impide la FK).
  it.each([
    ['createZone', () => actions.createZone({}, form(zoneForm))],
    ['updateZone', () => actions.updateZone({}, form(zoneForm))],
    ['deleteZone', () => actions.deleteZone({}, form(zoneForm))],
  ])('%s solo refresca el panel (las zonas no afectan al botón)', async (_name, run) => {
    const result = (await run()) as { error?: string; fieldErrors?: unknown };
    expect(result.error).toBeUndefined();
    expect(result.fieldErrors).toBeUndefined();
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith('/panel/[restaurantId]', 'layout');
  });
});
