/** Qué enseña la página del enlace: aviso de arriba y sección «Modificar». Pura, para probarla sin servidor. */
export type ManageViewInput = {
  /** Pendiente o confirmada y dentro del plazo (`reservation.canChange`). */
  canChange: boolean;
  /** Pendiente o confirmada (aunque ya fuera de plazo). */
  open: boolean;
  onlineEnabled: boolean;
  /** Hay datos del día (`day` y `ownDay`) para el selector. */
  hasDays: boolean;
  /** Días abiertos con alguna hora dentro de la antelación. */
  openDatesCount: number;
};

export type ManageView = {
  /** form: selector; call: aviso de llamar dentro de «Modificar»; none: sin sección. */
  modify: 'form' | 'call' | 'none';
  /** Texto de arriba: hasta cuándo se puede cambiar, sin horas online, o llamar (fuera de plazo). */
  note: 'changeUntil' | 'noChangeHours' | 'call' | 'none';
};

export function manageView(i: ManageViewInput): ManageView {
  if (!i.canChange) return { modify: 'none', note: i.open ? 'call' : 'none' };
  const form = i.onlineEnabled && i.hasDays && i.openDatesCount > 0;
  return form ? { modify: 'form', note: 'changeUntil' } : { modify: 'call', note: 'noChangeHours' };
}
