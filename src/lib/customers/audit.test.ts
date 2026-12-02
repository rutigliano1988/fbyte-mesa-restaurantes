import { describe, expect, it } from 'vitest';
import { AUDIT_ACTION_LABELS_ES, AUDIT_ACTIONS, auditActor, exportedCountText, type TeamMember } from './audit';

const team: TeamMember[] = [
  { userId: 'u1', name: 'Marta Ruiz', email: 'marta@example.com' },
  { userId: 'u2', name: '  ', email: 'luis@example.com' },
];

describe('registro de acciones sobre datos de clientes', () => {
  it('cada acción tiene su texto en castellano', () => {
    for (const action of AUDIT_ACTIONS) expect(AUDIT_ACTION_LABELS_ES[action].trim(), action).not.toBe('');
    expect(AUDIT_ACTION_LABELS_ES.marketing_revoked).toBe('Quitó el consentimiento comercial');
  });

  it('quién: la tarea automática, el nombre (o el email) o alguien que ya no está', () => {
    expect(auditActor('auto_anonymized', null, team)).toBe('Mesa (automático)');
    expect(auditActor('anonymized', 'u1', team)).toBe('Marta Ruiz');
    expect(auditActor('downloaded_data', 'u2', team)).toBe('luis@example.com');
    expect(auditActor('exported_csv', 'u3', team)).toBe('Alguien que ya no está en el equipo');
    expect(auditActor('marketing_revoked', null, team)).toBe('Alguien que ya no está en el equipo');
  });

  it('cuántos clientes salieron en la exportación', () => {
    expect(exportedCountText(1)).toBe('1 cliente');
    expect(exportedCountText(25)).toBe('25 clientes');
    expect(exportedCountText(null)).toBe('0 clientes');
  });
});
