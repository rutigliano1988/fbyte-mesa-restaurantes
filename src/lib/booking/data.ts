import 'server-only';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { PUBLIC_ALL_TAG, publicRestaurantTag } from '@/lib/public/tags';
import { isValidSlug } from '@/lib/slug';
import { createAdminClient } from '@/lib/supabase/admin';
import type { PublicBookingDay } from './online';
import { parsePublicBookingDay, parsePublicReservation, type PublicReservation } from './rows';

/**
 * Las funciones públicas de reserva solo las ejecuta service_role: se llaman desde el servidor con el cliente admin.
 * El día no se cachea (cambia con cada reserva).
 */
export async function getPublicBookingDay(rawSlug: string, date: string, tokenHash: string | null = null): Promise<PublicBookingDay | null> {
  const slug = rawSlug.trim().toLowerCase();
  if (!isValidSlug(slug)) return null;
  const { data, error } = await createAdminClient().rpc('get_public_booking_day', { p_slug: slug, p_date: date, p_token_hash: tokenHash });
  if (error) throw new Error(`get_public_booking_day: ${error.message}`);
  return parsePublicBookingDay(data);
}

/** Reserva del enlace (null si no existe o es de otro restaurante). */
export async function getPublicReservation(rawSlug: string, tokenHash: string): Promise<PublicReservation | null> {
  const slug = rawSlug.trim().toLowerCase();
  if (!isValidSlug(slug)) return null;
  const { data, error } = await createAdminClient().rpc('get_public_reservation', { p_slug: slug, p_token_hash: tokenHash });
  if (error) throw new Error(`get_public_reservation: ${error.message}`);
  return parsePublicReservation(data);
}

/**
 * ¿Sale el botón «Reservar»? (restaurante activo, reserva online activada y alguna mesa online). Cacheado con la
 * mini-web: los ajustes y las mesas invalidan su etiqueta al guardarse.
 */
export const isBookingEnabled = cache(async (rawSlug: string): Promise<boolean> => {
  const slug = rawSlug.trim().toLowerCase();
  if (!isValidSlug(slug)) return false;
  return unstable_cache(
    async () => {
      const { data, error } = await createAdminClient().rpc('public_booking_enabled', { p_slug: slug });
      if (error) throw new Error(`public_booking_enabled: ${error.message}`);
      return data === true;
    },
    ['public-booking-enabled', 'v1', slug],
    { tags: [publicRestaurantTag(slug), PUBLIC_ALL_TAG], revalidate: 3600 },
  )();
});
