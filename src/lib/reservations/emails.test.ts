import { describe, expect, it } from 'vitest';
import { canNotifyCustomer, EMAILS_LOAD_ERROR, emailsIntro, restaurantCanNotify, retryMessage } from './emails';

describe('avisos por email de la ficha', () => {
  it('solo con email, sin walk-in y con el restaurante publicado', () => {
    const base = { email: 'a@b.es', source: 'phone' as const, restaurantStatus: 'active' as const };
    expect(canNotifyCustomer(base)).toBe(true);
    expect(canNotifyCustomer({ ...base, email: null })).toBe(false);
    expect(canNotifyCustomer({ ...base, email: '' })).toBe(false);
    expect(canNotifyCustomer({ ...base, source: 'walk_in' })).toBe(false);
    expect(canNotifyCustomer({ ...base, restaurantStatus: 'setup' })).toBe(false);
  });

  it('en «Nueva» basta con que el restaurante esté publicado', () => {
    expect(restaurantCanNotify('active')).toBe(true);
    expect(restaurantCanNotify('setup')).toBe(false);
    expect(restaurantCanNotify('disabled')).toBe(false);
  });

  it('el texto de la sección según los avisos', () => {
    expect(emailsIntro(true)).toBe('El cliente recibe los avisos de esta reserva por email.');
    expect(emailsIntro(false)).toBe('El cliente no recibe avisos por email de esta reserva.');
    expect(EMAILS_LOAD_ERROR).toBe('No hemos podido cargar los emails. Recarga la página en un momento.');
  });

  it('el resultado de reintentar: éxito, error de la acción o fallo inesperado, sin enseñar nada en bruto', () => {
    expect(retryMessage({ success: 'Listo.' })).toEqual({ text: 'Listo.', error: false });
    expect(retryMessage({})).toEqual({ text: 'Hecho.', error: false });
    expect(retryMessage({ error: 'No se pudo.' })).toEqual({ text: 'No se pudo.', error: true });
    expect(retryMessage(null)).toEqual({ text: 'Algo ha fallado. Vuelve a intentarlo en un momento.', error: true });
  });
});
