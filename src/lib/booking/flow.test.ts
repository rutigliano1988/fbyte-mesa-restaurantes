import { describe, expect, it } from 'vitest';
import { getBookingMessages } from '@/lib/i18n/booking';
import { failureText, firstInvalid, flowReducer, initialFlow, isUnchanged, modifiedText, submitErrors, zoneFor, type FlowState } from './flow';
import type { OnlineSlot, SlotGroup } from './online';

const m = getBookingMessages('es');
const slot = (startMs: number, available = true): OnlineSlot => ({ minute: 1200, startMs, label: `${startMs}`, available });
const groups = (...slots: OnlineSlot[]): SlotGroup[] => [{ serviceKey: '1200', serviceName: 'Cena', slots }];

/** Día elegido, horas cargadas y la de 2 elegida. */
function ready(): FlowState {
  let s = flowReducer(initialFlow(null), { type: 'change', seq: 1, date: '2030-06-14' });
  s = flowReducer(s, { type: 'loaded', seq: 1, groups: groups(slot(1), slot(2), slot(3, false)) });
  return flowReducer(s, { type: 'pick', slot: slot(2) });
}

describe('estado del flujo de reserva', () => {
  it('al empezar: 2 personas, sin día y sin horas; al modificar, la hora actual elegida si sigue ofreciéndose', () => {
    expect(initialFlow(null)).toMatchObject({ party: 2, date: null, slot: null, status: 'idle' });
    const init = { partySize: 4, date: '2030-06-14', startMs: 2, zoneId: 'z', groups: groups(slot(1), slot(2)) };
    expect(initialFlow(init)).toMatchObject({ party: 4, date: '2030-06-14', zoneId: 'z', slot: slot(2), status: 'ready' });
    expect(initialFlow({ ...init, groups: groups(slot(2, false)) }).slot).toBeNull();
  });

  it('otro día: la hora elegida se quita en el momento (no espera a las horas nuevas)', () => {
    const s = flowReducer(ready(), { type: 'change', seq: 2, date: '2030-06-15' });
    expect(s).toMatchObject({ date: '2030-06-15', slot: null, status: 'loading', seq: 2 });
    expect(submitErrors(s, {})).toEqual({ startsAt: 'pickTime' });
  });

  it('otras personas o zona: la hora sigue elegida solo si las horas nuevas la ofrecen libre', () => {
    const s = flowReducer(ready(), { type: 'change', seq: 2, party: 4 });
    expect(s).toMatchObject({ party: 4, status: 'loading' });
    // Mientras cargan no se envía, aunque se vea elegida.
    expect(submitErrors(s, {})).toEqual({ startsAt: 'pickTime' });
    expect(flowReducer(s, { type: 'loaded', seq: 2, groups: groups(slot(2)) }).slot).toEqual(slot(2));
    expect(flowReducer(s, { type: 'loaded', seq: 2, groups: groups(slot(2, false)) }).slot).toBeNull();
  });

  it('si fallan las horas, no queda ninguna elegida', () => {
    const s = flowReducer(flowReducer(ready(), { type: 'change', seq: 2, zoneId: 'z' }), { type: 'failed', seq: 2 });
    expect(s).toMatchObject({ status: 'error', slot: null, groups: [] });
  });

  it('una respuesta vieja no pisa a la nueva (ni horas ni fallo)', () => {
    let s = flowReducer(ready(), { type: 'change', seq: 2, date: '2030-06-15' });
    s = flowReducer(s, { type: 'change', seq: 3, date: '2030-06-16' });
    const fresh = groups(slot(16));
    s = flowReducer(s, { type: 'loaded', seq: 3, groups: fresh });
    expect(flowReducer(s, { type: 'loaded', seq: 2, groups: groups(slot(15)) })).toBe(s);
    expect(flowReducer(s, { type: 'failed', seq: 2 })).toBe(s);
    expect(s.groups).toBe(fresh);
  });

  it('«se acaba de ocupar»: sin hora elegida y con alternativas, que se quedan al cargar el día otra vez', () => {
    let s = flowReducer(ready(), { type: 'taken', seq: 2, alternatives: [slot(1)] });
    expect(s).toMatchObject({ slot: null, status: 'loading', alternatives: [slot(1)], seq: 2 });
    s = flowReducer(s, { type: 'loaded', seq: 2, groups: groups(slot(1), slot(3)) });
    expect(s.alternatives).toEqual([slot(1)]);
    // Elegir una alternativa no quita su lista (el foco sigue en el botón pulsado) y se puede enviar.
    s = flowReducer(s, { type: 'pick', slot: slot(1) });
    expect(s).toMatchObject({ slot: slot(1), alternatives: [slot(1)] });
    expect(submitErrors(s, {})).toEqual({});
    // Cambiar algo después quita las alternativas.
    const again = flowReducer(s, { type: 'taken', seq: 3, alternatives: [slot(3)] });
    expect(flowReducer(again, { type: 'change', seq: 4, party: 3 }).alternatives).toEqual([]);
  });

  it('una alternativa elegida vale aunque la lista del día aún esté cargando; otra hora, no', () => {
    const taken = flowReducer(ready(), { type: 'taken', seq: 2, alternatives: [slot(1), slot(3)] });
    const picked = flowReducer(taken, { type: 'pick', slot: slot(3) });
    expect(picked).toMatchObject({ status: 'loading', slot: slot(3), alternatives: [slot(1), slot(3)] });
    expect(submitErrors(picked, {})).toEqual({});
    expect(submitErrors(flowReducer(taken, { type: 'pick', slot: slot(2) }), {})).toEqual({ startsAt: 'pickTime' });
    // Al llegar el día, sigue elegida si está en las alternativas o en la lista.
    expect(flowReducer(picked, { type: 'loaded', seq: 2, groups: groups(slot(1)) }).slot).toEqual(slot(3));
  });

  it('no se envía una hora que no está en la lista vigente ni sin día', () => {
    expect(submitErrors(initialFlow(null), {})).toEqual({ date: 'pickDate', startsAt: 'pickTime' });
    expect(submitErrors(flowReducer(ready(), { type: 'pick', slot: slot(9) }), {})).toEqual({ startsAt: 'pickTime' });
    expect(submitErrors(flowReducer(ready(), { type: 'pick', slot: slot(3, false) }), {})).toEqual({ startsAt: 'pickTime' });
    expect(submitErrors(ready(), { email: 'emailInvalid' })).toEqual({ email: 'emailInvalid' });
  });

  it('un grupo (sin selector de zona) no envía la zona elegida antes', () => {
    expect(zoneFor(8, 'z', 8)).toBe('z');
    expect(zoneFor(9, 'z', 8)).toBeNull();
  });
});

describe('avisos del flujo', () => {
  it('el primer campo con error, en el orden del formulario', () => {
    expect(firstInvalid({ privacy: 'privacyRequired', email: 'emailInvalid', startsAt: 'pickTime' })).toBe('startsAt');
    expect(firstInvalid({ notes: 'notesTooLong', partySize: 'partyInvalid' })).toBe('partySize');
    expect(firstInvalid({})).toBeNull();
  });

  it('con errores de campo del servidor, la alerta dice el del primer campo (no «Algo ha fallado»)', () => {
    expect(failureText(m, 'generic', { privacy: 'privacyRequired', email: 'emailInvalid' })).toBe(m.fields.emailInvalid);
    expect(failureText(m, 'generic')).toBe(m.errors.generic);
    expect(failureText(m, 'slotTaken', {})).toBe(m.errors.slotTaken);
  });

  it('un error con una clave fuera del orden del formulario no tiene campo al que ir, pero sí texto (y bloquea el envío)', () => {
    const errors = submitErrors(ready(), { marketing: 'privacyRequired' });
    expect(Object.keys(errors)).toEqual(['marketing']);
    expect(firstInvalid(errors)).toBeNull();
    expect(failureText(m, 'generic', errors)).toBe(m.fields.privacyRequired);
  });

  it('modificar sin cambiar nada: misma fecha, hora, personas y zona', () => {
    const initial = { partySize: 2, date: '2030-06-14', startMs: 2, zoneId: null };
    expect(isUnchanged(initial, { party: 2, date: '2030-06-14', startMs: 2, zoneId: null })).toBe(true);
    expect(isUnchanged(initial, { party: 3, date: '2030-06-14', startMs: 2, zoneId: null })).toBe(false);
    expect(isUnchanged(initial, { party: 2, date: '2030-06-14', startMs: 3, zoneId: null })).toBe(false);
    expect(isUnchanged(initial, { party: 2, date: '2030-06-14', startMs: 2, zoneId: 'z' })).toBe(false);
  });

  it('tras modificar, si queda pendiente se dice', () => {
    expect(modifiedText(m, 'pending')).toBe('Hemos guardado el cambio. El restaurante tiene que confirmarlo: te avisaremos por email.');
    expect(modifiedText(m, 'confirmed')).toBe(m.modifiedNotice);
    expect(modifiedText(m, undefined)).toBe(m.modifiedNotice);
  });
});
