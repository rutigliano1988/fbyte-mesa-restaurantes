import type { BookingError, BookingFieldError, BookingMessages } from '@/lib/i18n/booking';
import type { OnlineSlot, SlotGroup } from './online';

// Estado del flujo de reserva del navegador (BookingFlow), en funciones puras para poder probarlo sin DOM.

export type SlotsStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Lo elegido y las horas del día elegido. `seq`: la petición de horas vigente; las respuestas de otras se ignoran. */
export type FlowState = {
  party: number;
  date: string | null;
  zoneId: string | null;
  slot: OnlineSlot | null;
  status: SlotsStatus;
  groups: SlotGroup[];
  alternatives: OnlineSlot[];
  seq: number;
};

export type FlowAction =
  | { type: 'change'; seq: number; party?: number; date?: string; zoneId?: string | null }
  | { type: 'loaded'; seq: number; groups: SlotGroup[] }
  | { type: 'failed'; seq: number }
  | { type: 'pick'; slot: OnlineSlot }
  /** «Se acaba de ocupar»: se vuelven a pedir las horas (petición `seq`) y se enseñan las alternativas. */
  | { type: 'taken'; seq: number; alternatives: OnlineSlot[] };

export type FlowInitial = { partySize: number; date: string; startMs: number; zoneId: string | null; groups: SlotGroup[] };

function offered(slot: OnlineSlot, groups: readonly SlotGroup[]): boolean {
  return groups.some((g) => g.slots.some((s) => s.startMs === slot.startMs && s.available));
}

/** ¿Es una de las alternativas vigentes (las del último «se acaba de ocupar»)? */
function inAlternatives(slot: OnlineSlot, alternatives: readonly OnlineSlot[]): boolean {
  return alternatives.some((s) => s.startMs === slot.startMs && s.available);
}

/** Al reservar, nada elegido; al modificar, lo de la reserva (la hora, si sigue ofreciéndose). */
export function initialFlow(initial: FlowInitial | null): FlowState {
  if (!initial) return { party: 2, date: null, zoneId: null, slot: null, status: 'idle', groups: [], alternatives: [], seq: 0 };
  const slot = initial.groups.flatMap((g) => g.slots).find((s) => s.startMs === initial.startMs && s.available) ?? null;
  return { party: initial.partySize, date: initial.date, zoneId: initial.zoneId, slot, status: 'ready', groups: initial.groups, alternatives: [], seq: 0 };
}

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case 'change': {
      const date = action.date ?? state.date;
      return {
        ...state,
        party: action.party ?? state.party,
        date,
        zoneId: action.zoneId !== undefined ? action.zoneId : state.zoneId,
        // La hora elegida era de otro día: fuera ya, sin esperar a las horas nuevas.
        slot: date !== state.date ? null : state.slot,
        status: date ? 'loading' : 'idle',
        alternatives: [],
        seq: action.seq,
      };
    }
    case 'loaded':
      if (action.seq !== state.seq) return state;
      return {
        ...state,
        status: 'ready',
        groups: action.groups,
        slot: state.slot && (offered(state.slot, action.groups) || inAlternatives(state.slot, state.alternatives)) ? state.slot : null,
      };
    case 'failed':
      if (action.seq !== state.seq) return state;
      return { ...state, status: 'error', groups: [], slot: null, alternatives: [] };
    case 'pick':
      // Las alternativas se quedan hasta el siguiente cambio: quitar su recuadro dejaría el foco en el body.
      return { ...state, slot: action.slot };
    case 'taken':
      return { ...state, slot: null, status: 'loading', alternatives: action.alternatives, seq: action.seq };
  }
}

/** Por encima del máximo online no sale el selector de zona: la zona elegida antes no se envía. */
export function zoneFor(party: number, zoneId: string | null, maxOnlineParty: number): string | null {
  return party > maxOnlineParty ? null : zoneId;
}

/**
 * Errores antes de enviar: sin día, o sin una hora que sea de las alternativas vigentes (aunque la lista del día aún
 * cargue) o libre en la lista del día ya cargada (no mientras carga ni tras un fallo), más los de los datos.
 */
export function submitErrors(state: FlowState, details: Partial<Record<string, BookingFieldError>>): Partial<Record<string, BookingFieldError>> {
  const out: Partial<Record<string, BookingFieldError>> = {};
  if (!state.date) out.date = 'pickDate';
  const slot = state.slot;
  const valid = slot !== null && (inAlternatives(slot, state.alternatives) || (state.status === 'ready' && offered(slot, state.groups)));
  if (!valid) out.startsAt = 'pickTime';
  return { ...out, ...details };
}

/** Los campos en el orden en que salen en el formulario (el foco va al primero con error). */
export const FIELD_ORDER = ['partySize', 'date', 'startsAt', 'name', 'email', 'phone', 'notes', 'privacy'] as const;
export type FlowField = (typeof FIELD_ORDER)[number];

export function firstInvalid(errors: Partial<Record<string, BookingFieldError>>): FlowField | null {
  return FIELD_ORDER.find((k) => errors[k]) ?? null;
}

/** Texto de la alerta tras un fallo: el error del primer campo, si el servidor los trae; si no, el del código. */
export function failureText(m: Pick<BookingMessages, 'errors' | 'fields'>, error: BookingError, fieldErrors?: Partial<Record<string, BookingFieldError>>): string {
  const field = fieldErrors ? (firstInvalid(fieldErrors) ?? Object.keys(fieldErrors)[0]) : undefined;
  const code = field ? fieldErrors?.[field] : undefined;
  return code ? m.fields[code] : m.errors[error];
}

/** Modificar sin cambiar nada (misma fecha, hora, personas y zona): no se llama a la acción. */
export function isUnchanged(
  initial: { partySize: number; date: string; startMs: number; zoneId: string | null },
  sent: { party: number; date: string; startMs: number; zoneId: string | null },
): boolean {
  return initial.partySize === sent.party && initial.date === sent.date && initial.startMs === sent.startMs && initial.zoneId === sent.zoneId;
}

/** Aviso tras modificar: si queda pendiente de que la confirme el restaurante, se dice. */
export function modifiedText(m: Pick<BookingMessages, 'modifiedNotice' | 'modifiedPendingNotice'>, status: 'confirmed' | 'pending' | undefined): string {
  return status === 'pending' ? m.modifiedPendingNotice : m.modifiedNotice;
}
