/** Clases de las páginas públicas de reserva (diseño neutro con el acento del restaurante). */
export const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-neutral-900';
export const accentButton =
  `inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-5 py-3 font-bold text-[var(--on-accent)] hover:opacity-90 ` +
  `aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${focusRing}`;
export const outlineButton =
  `inline-flex items-center justify-center rounded-lg border-2 border-neutral-300 bg-white px-5 py-3 font-bold hover:border-neutral-500 ` +
  `aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${focusRing}`;
export const inputClass =
  'w-full rounded-lg border-2 border-neutral-300 bg-white px-3 py-2.5 text-neutral-900 focus:border-neutral-900 focus:outline-none aria-[invalid=true]:border-red-700';
