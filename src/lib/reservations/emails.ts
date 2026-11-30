import { GENERIC_ERROR } from '@/lib/forms';
import type { RestaurantStatus } from '@/lib/auth/guards';
import type { ReservationSource } from './codes';

export const EMAILS_LOAD_ERROR = 'No hemos podido cargar los emails. Recarga la página en un momento.';

/** Los avisos por email solo se activan con el restaurante publicado. */
export function restaurantCanNotify(status: RestaurantStatus): boolean {
  return status === 'active';
}

/** Casilla de avisos en la ficha: hay email de contacto, no es walk-in y el restaurante está publicado. */
export function canNotifyCustomer(input: { email: string | null; source: ReservationSource; restaurantStatus: RestaurantStatus }): boolean {
  return !!input.email && input.source !== 'walk_in' && restaurantCanNotify(input.restaurantStatus);
}

export function emailsIntro(notifyCustomer: boolean): string {
  return notifyCustomer ? 'El cliente recibe los avisos de esta reserva por email.' : 'El cliente no recibe avisos por email de esta reserva.';
}

/** Lo que se anuncia tras reintentar; null (la acción lanzó) da el texto genérico. */
export function retryMessage(res: { error?: string; success?: string } | null): { text: string; error: boolean } {
  if (!res) return { text: GENERIC_ERROR, error: true };
  if (res.error) return { text: res.error, error: true };
  return { text: res.success ?? 'Hecho.', error: false };
}
