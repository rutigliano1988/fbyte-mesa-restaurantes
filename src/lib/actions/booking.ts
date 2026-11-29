'use server';

import { headers } from 'next/headers';
import { after } from 'next/server';
import { getPublicBookingDay } from '@/lib/booking/data';
import { bookingError } from '@/lib/booking/errors';
import { isGroupRequest, nearestAlternatives, onlineSlots, type OnlineSlot, type SlotGroup } from '@/lib/booking/online';
import { clientIpFrom, withinChangeLimit, withinRateLimit, type RateLimitAction } from '@/lib/booking/rate-limit';
import {
  bookingRequestSchema,
  cancelRequestSchema,
  fieldCodes,
  modifyRequestSchema,
  slotsRequestSchema,
  type BookingRequest,
  type CancelRequest,
  type ModifyRequest,
  type SlotsRequest,
} from '@/lib/booking/schemas';
import { isTokenShape, newBookingIdentity, tokenHash } from '@/lib/booking/token';
import { verifyTurnstile } from '@/lib/booking/turnstile';
import { serviceDateOf } from '@/lib/reservations/day';
import { deliverOutbox } from '@/lib/email/deliver';
import { turnstileKeys } from '@/lib/env';
import type { BookingError, BookingFieldError } from '@/lib/i18n/booking';
import { createAdminClient } from '@/lib/supabase/admin';

// Acciones públicas (sin sesión): validan con los mismos esquemas que el navegador, pasan por el límite de intentos
// (y Turnstile en el alta) y llaman a las funciones de la BD con la clave de servicio. Nunca lanzan ni enseñan el
// mensaje de la BD: devuelven códigos que el navegador traduce al idioma del comensal.

export type SlotsResult = { ok: true; groups: SlotGroup[]; groupRequest: boolean } | { ok: false; error: BookingError };
export type BookingResult =
  | { ok: true; status: 'confirmed' | 'pending'; email: string }
  | { ok: false; error: BookingError; fieldErrors?: Partial<Record<string, BookingFieldError>>; alternatives?: OnlineSlot[] };
export type ChangeResult =
  | { ok: true; status?: 'confirmed' | 'pending' }
  | { ok: false; error: BookingError; alternatives?: OnlineSlot[] };

async function ip(): Promise<string> {
  return clientIpFrom(await headers());
}

async function limited(action: RateLimitAction, slug: string): Promise<boolean> {
  return !(await withinRateLimit(createAdminClient(), action, slug, await ip()));
}

/** Envía los emails anotados justo después de responder. */
function sendQueuedEmails(): void {
  try {
    after(async () => {
      await deliverOutbox();
    });
  } catch (e) {
    // La reserva ya está hecha: si no se puede programar el envío, la tarea horaria vacía la cola.
    console.error('[booking.after]', e instanceof Error ? e.name : 'error');
  }
}

/**
 * ¿El inicio pedido es del día de servicio elegido (en la zona del restaurante)? Si no, el navegador enseñaría un día
 * y la reserva quedaría en otro: no se guarda (`unavailable`). Sin reserva online ese día, `bookingClosed`.
 */
async function startsOnDate(slug: string, date: string, startsAt: string, hash: string | null): Promise<BookingError | null> {
  const day = await getPublicBookingDay(slug, date, hash);
  if (!day) return 'bookingClosed';
  return serviceDateOf(Date.parse(startsAt), day.timezone, day.services, day.exceptions) === date ? null : 'unavailable';
}

/** Si la hora se acaba de ocupar: las libres más cercanas de ese día (sin contar la propia reserva al modificar). */
async function alternativesFor(slug: string, date: string, partySize: number, zoneId: string | null, startMs: number, hash: string | null): Promise<OnlineSlot[]> {
  try {
    const day = await getPublicBookingDay(slug, date, hash);
    return day ? nearestAlternatives(onlineSlots(day, date, partySize, zoneId, Date.now()), startMs) : [];
  } catch (e) {
    console.error('[booking.alternatives]', e instanceof Error ? e.message : 'error');
    return [];
  }
}

/** Horas de un día para el paso «Hora» (al reservar y al modificar). */
export async function loadSlots(input: SlotsRequest): Promise<SlotsResult> {
  const parsed = slotsRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'generic' };
  const d = parsed.data;
  try {
    if (await limited('slots', d.slug)) return { ok: false, error: 'tooMany' };
    const hash = d.token && isTokenShape(d.token) ? tokenHash(d.token) : null;
    const day = await getPublicBookingDay(d.slug, d.date, hash);
    if (!day) return { ok: false, error: 'bookingClosed' };
    return { ok: true, groups: onlineSlots(day, d.date, d.partySize, d.zoneId, Date.now()), groupRequest: isGroupRequest(d.partySize, day.rules) };
  } catch (e) {
    console.error('[booking.loadSlots]', e instanceof Error ? e.message : 'error');
    return { ok: false, error: 'generic' };
  }
}

/** Alta online: Turnstile y límite de intentos antes de tocar la BD; el id y el token los pone la app. */
export async function createOnlineBooking(input: BookingRequest): Promise<BookingResult> {
  const parsed = bookingRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'generic', fieldErrors: fieldCodes(parsed.error) };
  const d = parsed.data;
  try {
    const keys = turnstileKeys();
    if (!keys) {
      console.error('[booking.create] faltan las claves de Turnstile en producción: no se aceptan reservas online');
      return { ok: false, error: 'turnstileMissing' };
    }
    if (await limited('book', d.slug)) return { ok: false, error: 'tooMany' };
    const check = await verifyTurnstile(d.turnstileToken, await ip(), { secret: keys.secretKey });
    if (check !== 'ok') return { ok: false, error: check === 'not_configured' ? 'turnstileMissing' : 'turnstile' };
    const wrongDay = await startsOnDate(d.slug, d.date, d.startsAt, null);
    if (wrongDay) return { ok: false, error: wrongDay };
    const identity = newBookingIdentity();
    const { data, error } = await createAdminClient().rpc('create_public_reservation', {
      p_slug: d.slug,
      p_id: identity.id,
      p_token_hash: identity.tokenHash,
      p_party: d.partySize,
      p_starts_at: d.startsAt,
      p_zone_id: d.zoneId,
      p_name: d.name,
      p_email: d.email,
      p_phone: d.phone,
      p_notes: d.notes,
      p_locale: d.locale,
      p_marketing_opt_in: d.marketing,
    });
    if (error) {
      const code = bookingError('booking.create', error);
      if (code !== 'slotTaken') return { ok: false, error: code };
      return { ok: false, error: code, alternatives: await alternativesFor(d.slug, d.date, d.partySize, d.zoneId, Date.parse(d.startsAt), null) };
    }
    const status = (data as { status?: string } | null)?.status;
    if (status !== 'pending' && status !== 'confirmed') {
      console.error('[booking.create] estado inesperado de la BD', status ?? 'sin estado');
      return { ok: false, error: 'generic' };
    }
    sendQueuedEmails();
    return { ok: true, status, email: d.email };
  } catch (e) {
    console.error('[booking.create]', e instanceof Error ? e.message : 'error');
    return { ok: false, error: 'generic' };
  }
}

/** El comensal cambia día, hora, personas o zona con su enlace (antes del límite de cancelación). */
export async function modifyOnlineBooking(input: ModifyRequest): Promise<ChangeResult> {
  const parsed = modifyRequestSchema.safeParse(input);
  if (!parsed.success || !isTokenShape(parsed.data.token)) return { ok: false, error: 'generic' };
  const d = parsed.data;
  try {
    if (await limited('token', d.slug)) return { ok: false, error: 'tooMany' };
    const hash = tokenHash(d.token);
    // Antes de contar el cambio: una hora de otro día no gasta uno de los 5.
    const wrongDay = await startsOnDate(d.slug, d.date, d.startsAt, hash);
    if (wrongDay) return { ok: false, error: wrongDay };
    // Además del límite por IP: 5 modificaciones al día por reserva (cada cambio encola emails; cancelar no cuenta).
    if (!(await withinChangeLimit(createAdminClient(), d.slug, hash))) return { ok: false, error: 'tooManyChanges' };
    const { data, error } = await createAdminClient().rpc('modify_public_reservation', {
      p_slug: d.slug,
      p_token_hash: hash,
      p_party: d.partySize,
      p_starts_at: d.startsAt,
      p_zone_id: d.zoneId,
    });
    if (error) {
      const code = bookingError('booking.modify', error);
      if (code !== 'slotTaken') return { ok: false, error: code };
      return { ok: false, error: code, alternatives: await alternativesFor(d.slug, d.date, d.partySize, d.zoneId, Date.parse(d.startsAt), hash) };
    }
    const status = (data as { status?: string } | null)?.status;
    if (status !== 'pending' && status !== 'confirmed') {
      console.error('[booking.modify] estado inesperado de la BD', status ?? 'sin estado');
      return { ok: false, error: 'generic' };
    }
    sendQueuedEmails();
    return { ok: true, status };
  } catch (e) {
    console.error('[booking.modify]', e instanceof Error ? e.message : 'error');
    return { ok: false, error: 'generic' };
  }
}

/** El comensal cancela con su enlace (antes del límite de cancelación). */
export async function cancelOnlineBooking(input: CancelRequest): Promise<ChangeResult> {
  const parsed = cancelRequestSchema.safeParse(input);
  if (!parsed.success || !isTokenShape(parsed.data.token)) return { ok: false, error: 'generic' };
  const d = parsed.data;
  try {
    if (await limited('token', d.slug)) return { ok: false, error: 'tooMany' };
    const { error } = await createAdminClient().rpc('cancel_public_reservation', { p_slug: d.slug, p_token_hash: tokenHash(d.token) });
    if (error) return { ok: false, error: bookingError('booking.cancel', error) };
    sendQueuedEmails();
    return { ok: true };
  } catch (e) {
    console.error('[booking.cancel]', e instanceof Error ? e.message : 'error');
    return { ok: false, error: 'generic' };
  }
}
