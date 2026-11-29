import { describe, expect, it } from 'vitest';
import { manageView, type ManageViewInput } from './manage-view';

const base: ManageViewInput = { canChange: true, open: true, onlineEnabled: true, hasDays: true, openDatesCount: 3 };

describe('manageView', () => {
  it('con plazo y días con horas: selector', () => {
    expect(manageView(base)).toEqual({ modify: 'form', note: 'changeUntil' });
  });
  it('reserva online desactivada: aviso de llamar y texto «sin horas», no «la puedes cambiar»', () => {
    expect(manageView({ ...base, onlineEnabled: false })).toEqual({ modify: 'call', note: 'noChangeHours' });
  });
  it('faltan los datos del día: aviso de llamar', () => {
    expect(manageView({ ...base, hasDays: false })).toEqual({ modify: 'call', note: 'noChangeHours' });
  });
  it('ningún día abierto con horas: aviso de llamar (la cancelación sigue)', () => {
    expect(manageView({ ...base, openDatesCount: 0 })).toEqual({ modify: 'call', note: 'noChangeHours' });
  });
  it('fuera de plazo y abierta: solo llamar', () => {
    expect(manageView({ ...base, canChange: false })).toEqual({ modify: 'none', note: 'call' });
  });
  it('cerrada (cancelada, completada…): nada', () => {
    expect(manageView({ ...base, canChange: false, open: false })).toEqual({ modify: 'none', note: 'none' });
  });
});
