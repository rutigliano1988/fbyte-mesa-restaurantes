'use client';

import { ActionForm, FormCheckboxGroup, FormField, FormTextArea } from '@/components/forms/ActionForm';
import { updateCustomer } from '@/lib/actions/customers';
import { CUSTOMER_NAME_MAX, CUSTOMER_NOTES_MAX } from '@/lib/customers/validation';
import { CUSTOMER_TAG_LABELS_ES, CUSTOMER_TAGS, type CustomerTag } from '@/lib/reservations/codes';

export type CustomerFormInitial = { name: string; phone: string; email: string; notes: string; tags: CustomerTag[] };

/** Datos de contacto, notas y etiquetas de la ficha (los tres roles). El consentimiento comercial no se toca aquí. */
export function CustomerForm({ restaurantId, customerId, initial }: { restaurantId: string; customerId: string; initial: CustomerFormInitial }) {
  return (
    <ActionForm action={updateCustomer} hidden={{ restaurantId, customerId }} submitLabel="Guardar cambios">
      <FormField label="Nombre" name="name" defaultValue={initial.name} maxLength={CUSTOMER_NAME_MAX} autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Teléfono (opcional)" name="phone" type="tel" defaultValue={initial.phone} autoComplete="off" hint="Si es de fuera, empieza por + y el prefijo." />
        <FormField label="Email (opcional)" name="email" type="email" defaultValue={initial.email} maxLength={254} autoComplete="off" />
      </div>
      <FormCheckboxGroup
        legend="Etiquetas"
        name="tags"
        options={CUSTOMER_TAGS.map((t) => ({ value: t, label: CUSTOMER_TAG_LABELS_ES[t], defaultChecked: initial.tags.includes(t) }))}
      />
      <FormTextArea
        label="Notas internas (opcional)"
        name="notes"
        rows={4}
        defaultValue={initial.notes}
        maxLength={CUSTOMER_NOTES_MAX}
        hint="El cliente puede pedir ver estas notas. Escribe solo lo que no te importaría enseñarle."
      />
    </ActionForm>
  );
}
