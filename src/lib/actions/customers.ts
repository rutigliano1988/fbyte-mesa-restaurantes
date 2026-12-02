'use server';

import { customerFormSchema, readCustomerForm } from '@/lib/customers/validation';
import { dbError, mapDbError } from '@/lib/db-errors';
import { fieldErrorsFrom, type FormState } from '@/lib/forms';
import { uuidSchema } from '@/lib/validation/schemas';
import { runPanelAction } from './run';

// Los clientes no salen en la web pública: solo se refresca el panel.
const PANEL_ONLY = { publicData: false };
const isUuid = (value: unknown): value is string => typeof value === 'string' && uuidSchema.safeParse(value).success;

function field(fd: FormData, key: string): string {
  const value = fd.get(key);
  return typeof value === 'string' ? value : '';
}

/** Editar la ficha (los tres roles). Teléfono o email de otra ficha: el error va junto al campo. */
export async function updateCustomer(_prev: FormState, fd: FormData): Promise<FormState> {
  const customerId = field(fd, 'customerId');
  if (!isUuid(customerId)) return { error: mapDbError('INVALID_INPUT') };
  const parsed = customerFormSchema.safeParse(readCustomerForm(fd));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  return runPanelAction(
    field(fd, 'restaurantId'),
    'customers.view',
    async (supabase): Promise<FormState> => {
      const { error } = await supabase.rpc('update_customer', {
        p_customer_id: customerId,
        p_name: d.name,
        p_phone: d.phone,
        p_email: d.email,
        p_notes: d.notes,
        p_tags: d.tags,
      });
      if (error) {
        if (/DUPLICATE_PHONE/.test(error.message)) return { fieldErrors: { phone: mapDbError(error.message) } };
        if (/DUPLICATE_EMAIL/.test(error.message)) return { fieldErrors: { email: mapDbError(error.message) } };
        return { error: dbError('clientes.updateCustomer', error) };
      }
      return { success: 'Cambios guardados.' };
    },
    PANEL_ONLY,
  );
}

/** «Quitar consentimiento» (los tres roles): deja de salir en la exportación CSV. */
export async function revokeMarketing(restaurantId: string, customerId: string): Promise<FormState> {
  if (!isUuid(customerId)) return { error: mapDbError('INVALID_INPUT') };
  return runPanelAction(
    restaurantId,
    'customers.view',
    async (supabase) => {
      const { error } = await supabase.rpc('revoke_customer_marketing', { p_customer_id: customerId });
      if (error) return { error: dbError('clientes.revokeMarketing', error) };
      return { success: 'Consentimiento quitado. Ya no saldrá en la exportación de clientes.' };
    },
    PANEL_ONLY,
  );
}

/** «Borrar sus datos» (solo el Administrador): la ficha y sus reservas quedan sin datos personales. */
export async function anonymizeCustomer(restaurantId: string, customerId: string): Promise<FormState> {
  if (!isUuid(customerId)) return { error: mapDbError('INVALID_INPUT') };
  return runPanelAction(
    restaurantId,
    'customers.delete',
    async (supabase) => {
      const { error } = await supabase.rpc('anonymize_customer', { p_customer_id: customerId });
      if (error) return { error: dbError('clientes.anonymizeCustomer', error) };
      return { success: 'Datos borrados. Sus reservas se quedan, sin datos personales, para tus estadísticas.' };
    },
    PANEL_ONLY,
  );
}
