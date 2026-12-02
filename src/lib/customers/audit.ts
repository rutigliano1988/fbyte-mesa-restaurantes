import { BRAND } from '@/config/brand';
import { plural } from './format';

/** Acciones del registro (igual que el tipo public.customer_audit_action). */
export const AUDIT_ACTIONS = ['anonymized', 'auto_anonymized', 'exported_csv', 'downloaded_data', 'marketing_revoked'] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_LABELS_ES: Record<AuditAction, string> = {
  anonymized: 'Borró sus datos',
  auto_anonymized: 'Borró sus datos tras 3 años sin actividad',
  exported_csv: 'Exportó a CSV los clientes con consentimiento comercial',
  downloaded_data: 'Descargó sus datos (PDF)',
  marketing_revoked: 'Quitó el consentimiento comercial',
};

export type TeamMember = { userId: string; name: string | null; email: string };

/**
 * Quién lo hizo: la tarea automática («Mesa (automático)»), la persona del equipo (su nombre o, si no tiene, su
 * email) o, si ya no está en el equipo o se borró su cuenta, un texto genérico.
 */
export function auditActor(action: AuditAction, actorId: string | null, team: readonly TeamMember[]): string {
  if (action === 'auto_anonymized') return `${BRAND.productName} (automático)`;
  const member = actorId ? team.find((m) => m.userId === actorId) : undefined;
  if (!member) return 'Alguien que ya no está en el equipo';
  return member.name?.trim() || member.email;
}

/** Texto de la columna «Cliente» cuando no es una ficha: cuántos salieron en la exportación. */
export function exportedCountText(rows: number | null): string {
  return plural(rows ?? 0, 'cliente', 'clientes');
}
