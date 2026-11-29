import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicBookingDay } from '@/lib/booking/online';
import { DEFAULT_BOOKING_SETTINGS } from '@/lib/reservations/settings';

vi.mock('server-only', () => ({}));
const after = vi.fn();
vi.mock('next/server', () => ({ after: (fn: () => unknown) => after(fn) }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.7' }) }));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>();
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));
const verifyTurnstile = vi.fn(async () => 'ok' as const);
vi.mock('@/lib/booking/turnstile', () => ({ verifyTurnstile: (...a: unknown[]) => verifyTurnstile(...(a as [])) }));
const getPublicBookingDay = vi.fn<() => Promise<PublicBookingDay | null>>();
vi.mock('@/lib/booking/data', () => ({ getPublicBookingDay: (...a: unknown[]) => getPublicBookingDay(...(a as [])) }));
const deliverOutbox = vi.fn();
vi.mock('@/lib/email/deliver', () => ({ deliverOutbox: () => deliverOutbox() }));

const { cancelOnlineBooking, createOnlineBooking, loadSlots, modifyOnlineBooking } = await import('./booking');
const { manageTokenWith, tokenHash } = await import('@/lib/booking/token');

const SECRET = 's'.repeat(32);
const TOKEN = manageTokenWith(SECRET, '11111111-1111-4111-8111-111111111111');
const START = '2030-06-14T19:00:00.000Z';
const request = {
  slug: 'la-taberna',
  date: '2030-06-14',
  partySize: 2,
  startsAt: START,
  zoneId: null,
  name: 'Ana',
  email: 'Ana@Example.com',
  phone: '612345678',
  notes: '',
  privacy: true,
  marketing: true,
  locale: 'en' as const,
  turnstileToken: 'tok',
};
const day: PublicBookingDay = {
  timezone: 'Europe/Madrid',
  rules: { ...DEFAULT_BOOKING_SETTINGS, defaultDurationMin: 60, minAdvanceMin: 0, maxAdvanceDays: 365 * 10 },
  services: [{ name: 'Cena', weekday: 5, startMinute: 1200, endMinute: 1380, lastBookingMinute: 1320, slotIntervalMin: 30 }],
  exceptions: [],
  zones: [],
  tables: [{ id: 't', zoneId: 'z', zoneName: 'Sala', zonePosition: 0, name: 'T1', minCapacity: 1, maxCapacity: 4, onlineBookable: true, active: true, position: 0 }],
  occupancy: [{ reservationId: '', tableId: 't', startMs: Date.parse(START), endMs: Date.parse(START) + 30 * 60_000 }],
  blocks: [],
};

/** rpc: hit_rate_limit dice que sí; el resto, lo que diga `result`. */
function db(result: { data: unknown; error: { message: string } | null }, limitOk = true) {
  rpc.mockImplementation(async (fn) => (fn === 'hit_rate_limit' ? { data: limitOk, error: null } : result));
}

beforeEach(() => {
  vi.stubEnv('MANAGE_TOKEN_SECRET', SECRET);
  vi.stubEnv('VERCEL_ENV', undefined); // local: claves de prueba de Turnstile (en preview ya no valen, decisión 18)
  vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '');
  vi.stubEnv('TURNSTILE_SECRET_KEY', '');
  rpc.mockReset();
  after.mockReset();
  verifyTurnstile.mockClear();
  getPublicBookingDay.mockReset();
  getPublicBookingDay.mockResolvedValue(day);
});

afterEach(() => vi.restoreAllMocks());

describe('alta online', () => {
  it('con Turnstile y dentro del límite: crea la reserva con id y huella de la app y envía los emails después', async () => {
    db({ data: { id: 'x', status: 'confirmed', table_ids: ['t'] }, error: null });
    expect(await createOnlineBooking(request)).toEqual({ ok: true, status: 'confirmed', email: 'ana@example.com' });
    const call = rpc.mock.calls.find(([fn]) => fn === 'create_public_reservation');
    const args = call?.[1] as Record<string, unknown>;
    expect(args).toMatchObject({ p_slug: 'la-taberna', p_party: 2, p_starts_at: START, p_email: 'ana@example.com', p_phone: '+34612345678', p_notes: null, p_locale: 'en', p_marketing_opt_in: true });
    expect(args.p_token_hash).toBe(tokenHash(manageTokenWith(SECRET, args.p_id as string)));
    // Las claves de prueba de Cloudflare en desarrollo; la IP real va a Turnstile, pero nunca a la BD.
    expect(verifyTurnstile).toHaveBeenCalledWith('tok', '203.0.113.7', { secret: '1x0000000000000000000000000000000AA' });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('203.0.113.7');
    expect(after).toHaveBeenCalledOnce();
  });

  it('errores de los campos como códigos, sin tocar la BD', async () => {
    const r = await createOnlineBooking({ ...request, email: 'mal', privacy: false });
    expect(r).toEqual({ ok: false, error: 'generic', fieldErrors: { email: 'emailInvalid', privacy: 'privacyRequired' } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('demasiados intentos, Turnstile fallido o sin claves en producción: no se crea nada', async () => {
    db({ data: null, error: null }, false);
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'tooMany' });
    db({ data: null, error: null });
    verifyTurnstile.mockResolvedValueOnce('failed' as never);
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'turnstile' });
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'turnstileMissing' });
    expect(rpc.mock.calls.some(([fn]) => fn === 'create_public_reservation')).toBe(false);
    expect(after).not.toHaveBeenCalled();
  });

  it('orden del alta: el límite de intentos va antes que Turnstile y, si salta, Turnstile ni se llama', async () => {
    db({ data: null, error: null }, false);
    await createOnlineBooking(request);
    expect(verifyTurnstile).not.toHaveBeenCalled();

    rpc.mockReset();
    db({ data: null, error: null });
    verifyTurnstile.mockResolvedValueOnce('failed' as never);
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'turnstile' });
    const hitIndex = rpc.mock.calls.findIndex(([fn]) => fn === 'hit_rate_limit');
    expect(hitIndex).toBeGreaterThanOrEqual(0);
    expect(rpc.mock.invocationCallOrder[hitIndex]).toBeLessThan(verifyTurnstile.mock.invocationCallOrder[0]);
  });

  it('si after() lanza, la reserva sigue siendo correcta', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    after.mockImplementation(() => {
      throw new Error('sin contexto');
    });
    db({ data: { id: 'x', status: 'confirmed', table_ids: ['t'] }, error: null });
    expect(await createOnlineBooking(request)).toEqual({ ok: true, status: 'confirmed', email: 'ana@example.com' });
    expect(log).toHaveBeenCalledWith('[booking.after]', 'Error');
  });

  it('un estado inesperado de la BD no se toma por confirmado: generic y se registra sin datos personales', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    db({ data: { id: 'x', status: 'cancelled' }, error: null });
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'generic' });
    db({ data: null, error: null });
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'generic' });
    expect(after).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/ana@example|612345678|203\.0\.113/i);
  });

  it('hora recién ocupada: SLOT_TAKEN con las horas libres más cercanas', async () => {
    db({ data: null, error: { message: 'SLOT_TAKEN' } });
    getPublicBookingDay.mockResolvedValue(day);
    const r = await createOnlineBooking(request);
    expect(r).toMatchObject({ ok: false, error: 'slotTaken' });
    expect(r.ok ? [] : r.alternatives?.map((s) => s.label)).toEqual(['20:00', '21:30', '22:00']);
  });

  it('otros errores de la BD: su código o el genérico (sin enseñar el mensaje)', async () => {
    db({ data: null, error: { message: 'BOOKING_CLOSED' } });
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'bookingClosed' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db({ data: null, error: { message: 'connection refused' } });
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'generic' });
  });
});

describe('la hora pedida tiene que ser del día de servicio elegido', () => {
  const change = { slug: 'la-taberna', token: TOKEN, date: '2030-06-14', partySize: 3, startsAt: START, zoneId: null };
  // El sábado 15 a las 20:00 en Madrid, con el viernes 14 elegido: el resumen diría un día y la reserva sería de otro.
  const OTHER_DAY = '2030-06-15T18:00:00.000Z';

  it('alta: unavailable sin llamar a create_public_reservation', async () => {
    db({ data: { id: 'x', status: 'confirmed', table_ids: ['t'] }, error: null });
    expect(await createOnlineBooking({ ...request, startsAt: OTHER_DAY })).toEqual({ ok: false, error: 'unavailable' });
    expect(rpc.mock.calls.some(([fn]) => fn === 'create_public_reservation')).toBe(false);
    expect(getPublicBookingDay).toHaveBeenCalledWith('la-taberna', '2030-06-14', null);
    expect(after).not.toHaveBeenCalled();
  });

  it('modificar: unavailable sin llamar a modify_public_reservation ni gastar uno de los 5 cambios', async () => {
    db({ data: { status: 'confirmed', table_ids: [] }, error: null });
    expect(await modifyOnlineBooking({ ...change, startsAt: OTHER_DAY })).toEqual({ ok: false, error: 'unavailable' });
    expect(rpc.mock.calls.some(([fn]) => fn === 'modify_public_reservation')).toBe(false);
    expect(rpc.mock.calls.some(([fn, a]) => fn === 'hit_rate_limit' && String(a.p_key).startsWith('change:'))).toBe(false);
    expect(getPublicBookingDay).toHaveBeenCalledWith('la-taberna', '2030-06-14', tokenHash(TOKEN));
  });

  it('la madrugada de una cena que pasa de medianoche es del día elegido', async () => {
    getPublicBookingDay.mockResolvedValue({ ...day, services: [{ ...day.services[0], endMinute: 1530, lastBookingMinute: 1470 }] });
    db({ data: { id: 'x', status: 'confirmed', table_ids: ['t'] }, error: null });
    // Sábado 15 a las 00:30 en Madrid: de la cena del viernes 14.
    expect(await createOnlineBooking({ ...request, startsAt: '2030-06-14T22:30:00.000Z' })).toMatchObject({ ok: true });
    expect(await createOnlineBooking({ ...request, date: '2030-06-15', startsAt: '2030-06-14T22:30:00.000Z' })).toEqual({ ok: false, error: 'unavailable' });
  });

  it('sin reserva online ese día: bookingClosed, sin tocar la reserva', async () => {
    getPublicBookingDay.mockResolvedValue(null);
    db({ data: { status: 'confirmed', table_ids: [] }, error: null });
    expect(await createOnlineBooking(request)).toEqual({ ok: false, error: 'bookingClosed' });
    expect(await modifyOnlineBooking(change)).toEqual({ ok: false, error: 'bookingClosed' });
    expect(rpc.mock.calls.some(([fn]) => fn === 'create_public_reservation' || fn === 'modify_public_reservation')).toBe(false);
  });
});

describe('horas libres', () => {
  it('del día pedido, con el límite de intentos; sin reserva online, bookingClosed', async () => {
    db({ data: null, error: null });
    getPublicBookingDay.mockResolvedValueOnce(day);
    const r = await loadSlots({ slug: 'la-taberna', date: '2030-06-14', partySize: 2, zoneId: null, token: TOKEN });
    expect(r.ok && r.groups[0].slots.map((s) => `${s.label}${s.available ? '' : '×'}`)).toEqual(['20:00', '20:30×', '21:00×', '21:30', '22:00']);
    expect(getPublicBookingDay).toHaveBeenCalledWith('la-taberna', '2030-06-14', tokenHash(TOKEN));
    getPublicBookingDay.mockResolvedValueOnce(null);
    expect(await loadSlots({ slug: 'la-taberna', date: '2030-06-14', partySize: 2, zoneId: null, token: null })).toEqual({ ok: false, error: 'bookingClosed' });
    db({ data: null, error: null }, false);
    expect(await loadSlots({ slug: 'la-taberna', date: '2030-06-14', partySize: 2, zoneId: null, token: null })).toEqual({ ok: false, error: 'tooMany' });
  });
});

describe('modificar y cancelar con el token', () => {
  const change = { slug: 'la-taberna', token: TOKEN, date: '2030-06-14', partySize: 3, startsAt: START, zoneId: null };

  it('modificar manda la huella (nunca el token) y envía los emails', async () => {
    db({ data: { status: 'pending', table_ids: [] }, error: null });
    expect(await modifyOnlineBooking(change)).toEqual({ ok: true, status: 'pending' });
    const args = rpc.mock.calls.find(([fn]) => fn === 'modify_public_reservation')?.[1];
    expect(args).toEqual({ p_slug: 'la-taberna', p_token_hash: tokenHash(TOKEN), p_party: 3, p_starts_at: START, p_zone_id: null });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(TOKEN);
    expect(after).toHaveBeenCalledOnce();
  });

  it('fuera de plazo, token que no existe o mal formado', async () => {
    db({ data: null, error: { message: 'CHANGE_CLOSED' } });
    expect(await modifyOnlineBooking(change)).toEqual({ ok: false, error: 'changeClosed' });
    expect(await cancelOnlineBooking({ slug: 'la-taberna', token: TOKEN })).toEqual({ ok: false, error: 'changeClosed' });
    db({ data: null, error: { message: 'NOT_FOUND' } });
    expect(await cancelOnlineBooking({ slug: 'la-taberna', token: TOKEN })).toEqual({ ok: false, error: 'notFound' });
    expect(await cancelOnlineBooking({ slug: 'la-taberna', token: 'corto' })).toEqual({ ok: false, error: 'generic' });
  });

  it('si la hora se ocupa al modificar, las alternativas se piden con la huella para no contar la propia reserva', async () => {
    db({ data: null, error: { message: 'SLOT_TAKEN' } });
    getPublicBookingDay.mockResolvedValue(day);
    const r = await modifyOnlineBooking(change);
    expect(r).toMatchObject({ ok: false, error: 'slotTaken' });
    expect(getPublicBookingDay).toHaveBeenCalledWith('la-taberna', '2030-06-14', tokenHash(TOKEN));
    expect(after).not.toHaveBeenCalled();
  });

  it('un estado inesperado de la BD al modificar: generic, sin emails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    db({ data: { status: 'no_show' }, error: null });
    expect(await modifyOnlineBooking(change)).toEqual({ ok: false, error: 'generic' });
    expect(after).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
  });

  it('cancelar dentro de plazo', async () => {
    db({ data: null, error: null });
    expect(await cancelOnlineBooking({ slug: 'la-taberna', token: TOKEN })).toEqual({ ok: true });
    expect(after).toHaveBeenCalledOnce();
  });
});

describe('límite de modificaciones por reserva (5 al día)', () => {
  const change = { slug: 'la-taberna', token: TOKEN, date: '2030-06-14', partySize: 3, startsAt: START, zoneId: null };
  const changeKeys = () => rpc.mock.calls.filter(([fn, a]) => fn === 'hit_rate_limit' && String(a.p_key).startsWith('change:')).map(([, a]) => a);

  /** hit_rate_limit con contadores de verdad: dice que no al pasar de p_max_hits. */
  function counting() {
    const hits = new Map<string, number>();
    rpc.mockImplementation(async (fn, args) => {
      if (fn !== 'hit_rate_limit') return { data: { status: 'confirmed', table_ids: [] }, error: null };
      const n = (hits.get(String(args.p_key)) ?? 0) + 1;
      hits.set(String(args.p_key), n);
      return { data: n <= Number(args.p_max_hits), error: null };
    });
  }

  it('el sexto intento del mismo token devuelve tooManyChanges sin llamar a la BD', async () => {
    counting();
    for (let i = 0; i < 5; i++) expect(await modifyOnlineBooking(change)).toEqual({ ok: true, status: 'confirmed' });
    expect(await modifyOnlineBooking(change)).toEqual({ ok: false, error: 'tooManyChanges' });
    expect(rpc.mock.calls.filter(([fn]) => fn === 'modify_public_reservation')).toHaveLength(5);
    expect(after).toHaveBeenCalledTimes(5);
  });

  it('clave change:<slug>:<huella secreta>, de 5 al día; no contiene el token ni su huella', async () => {
    counting();
    await modifyOnlineBooking(change);
    const [hit] = changeKeys();
    expect(hit).toMatchObject({ p_max_hits: 5, p_window_seconds: 86_400 });
    expect(hit.p_key).toMatch(/^change:la-taberna:[0-9a-f]{32}$/);
    const raw = tokenHash(TOKEN);
    expect(hit.p_key).not.toContain(TOKEN);
    expect(hit.p_key).not.toContain(raw);
    expect(hit.p_key).not.toContain(raw.slice(0, 32));
  });

  it('con el límite por IP superado ni se cuenta el cambio', async () => {
    db({ data: null, error: null }, false);
    expect(await modifyOnlineBooking(change)).toEqual({ ok: false, error: 'tooMany' });
    expect(changeKeys()).toHaveLength(0);
  });

  it('cancelar no tiene este límite: ni lo consulta, aunque ya esté agotado', async () => {
    counting();
    for (let i = 0; i < 6; i++) await modifyOnlineBooking(change);
    rpc.mockClear();
    counting();
    expect(await cancelOnlineBooking({ slug: 'la-taberna', token: TOKEN })).toEqual({ ok: true });
    expect(changeKeys()).toHaveLength(0);
  });

  it('si la BD falla al comprobarlo, deja pasar y lo registra', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockImplementation(async (fn, args) => {
      if (fn === 'hit_rate_limit') return String(args.p_key).startsWith('change:') ? { data: null, error: { message: 'boom', code: 'XX000' } as never } : { data: true, error: null };
      return { data: { status: 'confirmed', table_ids: [] }, error: null };
    });
    expect(await modifyOnlineBooking(change)).toEqual({ ok: true, status: 'confirmed' });
    expect(log).toHaveBeenCalledWith('[rate-limit] no se pudo comprobar', 'change', 'XX000');
  });
});
