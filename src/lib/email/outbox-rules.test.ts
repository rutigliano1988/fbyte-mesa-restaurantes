import { describe, expect, it } from 'vitest';
import { EMAIL_KIND_LABELS_ES, EMAIL_KINDS, emailKindsFor, failedEmailText, isCustomerKind } from './outbox-rules';

const base = { op: 'UPDATE' as const, moved: false, source: 'online' as const, actor: 'staff' as const, notifySwitchedOn: false };

describe('reglas de encolado (espejo de la BD)', () => {
  it('altas', () => {
    expect(emailKindsFor({ ...base, op: 'INSERT', oldStatus: null, newStatus: 'pending', actor: 'customer' })).toEqual(['customer_pending', 'restaurant_request']);
    expect(emailKindsFor({ ...base, op: 'INSERT', oldStatus: null, newStatus: 'confirmed', actor: 'customer' })).toEqual(['customer_confirmed', 'restaurant_new']);
    expect(emailKindsFor({ ...base, op: 'INSERT', oldStatus: null, newStatus: 'confirmed', source: 'phone' })).toEqual(['customer_confirmed']);
    expect(emailKindsFor({ ...base, op: 'INSERT', oldStatus: null, newStatus: 'seated', source: 'walk_in' })).toEqual([]);
  });

  it('cambios de estado, de hora y de avisos', () => {
    expect(emailKindsFor({ ...base, oldStatus: 'pending', newStatus: 'confirmed' })).toEqual(['customer_confirmed']);
    expect(emailKindsFor({ ...base, oldStatus: 'pending', newStatus: 'rejected' })).toEqual(['customer_rejected']);
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'cancelled_customer', actor: 'customer' })).toEqual(['customer_cancelled', 'restaurant_cancelled']);
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'cancelled_restaurant' })).toEqual(['customer_cancelled']);
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'pending', moved: true, actor: 'customer' })).toEqual(['customer_modified', 'restaurant_modified']);
    expect(emailKindsFor({ ...base, oldStatus: 'rejected', newStatus: 'confirmed' })).toEqual(['customer_confirmed']);
    expect(emailKindsFor({ ...base, oldStatus: 'rejected', newStatus: 'pending' })).toEqual([]);
    expect(emailKindsFor({ ...base, oldStatus: 'seated', newStatus: 'completed', actor: 'system' })).toEqual([]);
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'confirmed', notifySwitchedOn: true })).toEqual(['customer_confirmed']);
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'confirmed' })).toEqual([]);
  });

  it('si se activan los avisos a la vez que cambia la hora, el primer email es el del estado, no el del cambio', () => {
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'confirmed', moved: true, notifySwitchedOn: true })).toEqual(['customer_confirmed']);
    expect(emailKindsFor({ ...base, oldStatus: 'pending', newStatus: 'pending', moved: true, notifySwitchedOn: true })).toEqual(['customer_pending']);
    expect(emailKindsFor({ ...base, oldStatus: 'pending', newStatus: 'confirmed', moved: true, notifySwitchedOn: true })).toEqual(['customer_confirmed']);
    // El aviso al restaurante de un cambio del comensal no se pierde.
    expect(emailKindsFor({ ...base, oldStatus: 'confirmed', newStatus: 'pending', moved: true, actor: 'customer', notifySwitchedOn: true })).toEqual([
      'customer_pending',
      'restaurant_modified',
    ]);
  });

  it('etiquetas y avisos en castellano para todos los tipos', () => {
    for (const kind of EMAIL_KINDS) {
      expect(EMAIL_KIND_LABELS_ES[kind].trim()).not.toBe('');
      expect(failedEmailText(kind)).toMatch(/^No pudimos enviar el email de .+\.$/);
    }
    expect(isCustomerKind('customer_reminder')).toBe(true);
    expect(isCustomerKind('restaurant_new')).toBe(false);
    expect(failedEmailText('customer_confirmed')).toBe('No pudimos enviar el email de confirmación al cliente.');
  });
});
