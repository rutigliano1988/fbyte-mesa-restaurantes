import type { ReservationStatus } from '@/lib/reservations/codes';

/** Color del estado en la página del enlace (siempre con su texto al lado). */
export const PUBLIC_STATUS_STYLES: Record<ReservationStatus, string> = {
  pending: 'border-amber-700 bg-amber-50 text-amber-900',
  confirmed: 'border-green-700 bg-green-50 text-green-900',
  seated: 'border-green-700 bg-green-50 text-green-900',
  completed: 'border-neutral-400 bg-neutral-50 text-neutral-700',
  cancelled_customer: 'border-red-700 bg-red-50 text-red-900',
  cancelled_restaurant: 'border-red-700 bg-red-50 text-red-900',
  rejected: 'border-red-700 bg-red-50 text-red-900',
  no_show: 'border-neutral-400 bg-neutral-50 text-neutral-700',
};
