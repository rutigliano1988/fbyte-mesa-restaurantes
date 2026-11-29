import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/lib/i18n/locales';
import { RESERVATION_STATUSES } from '@/lib/reservations/codes';
import { BOOKING_ERRORS, BOOKING_FIELD_ERRORS, BOOKING_MESSAGES, getBookingMessages } from './index';

/** Todos los textos de un objeto de mensajes (las funciones, con datos de ejemplo). */
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value === 'function') return [[path, String((value as (...a: unknown[]) => unknown)('X', 'Y', 'Z'))]];
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
  return [];
}

describe('textos de la reserva online', () => {
  it('los seis idiomas, con las mismas claves y sin textos vacíos', () => {
    expect(Object.keys(BOOKING_MESSAGES).sort()).toEqual([...LOCALES].sort());
    const keys = texts(BOOKING_MESSAGES.es).map(([k]) => k);
    for (const locale of LOCALES) {
      const all = texts(getBookingMessages(locale));
      expect(all.map(([k]) => k), locale).toEqual(keys);
      for (const [key, text] of all) expect(text.trim(), `${locale}.${key}`).not.toBe('');
      const m = getBookingMessages(locale);
      expect(Object.keys(m.errors).sort(), locale).toEqual([...BOOKING_ERRORS].sort());
      expect(Object.keys(m.fields).sort(), locale).toEqual([...BOOKING_FIELD_ERRORS].sort());
      expect(Object.keys(m.status).sort(), locale).toEqual([...RESERVATION_STATUSES].sort());
      expect(m.groupNotice(8), locale).toContain('8');
      expect(m.partyOption(1), locale).not.toBe(m.partyOption(2).replace('2', '1'));
      expect(m.emails.subject.customer_confirmed('La Taberna'), locale).toContain('La Taberna');
      expect(m.emailSent('ana@example.com'), locale).toContain('ana@example.com');
    }
  });

  it('en castellano, los textos de las decisiones', () => {
    const es = getBookingMessages('es');
    expect(es.errors.slotTaken).toBe('Vaya, esa hora se acaba de ocupar. Te enseño las más cercanas.');
    expect(es.errors.tooMany).toBe('Has hecho demasiados intentos. Espera unos minutos y vuelve a probar.');
    expect(es.errors.turnstile).toBe('No hemos podido comprobar que no eres un robot. Vuelve a intentarlo.');
    expect(es.groupNotice(8)).toBe('Para grupos de más de 8 personas enviamos una solicitud al restaurante.');
    expect(es.emailSent('ana@example.com')).toBe('Te hemos enviado un email a ana@example.com.');
    expect(es.callToChange('910 00 00 00')).toBe('Para cambiar algo, llama al restaurante: 910 00 00 00.');
    expect(es.emails.manage).toBe('Gestionar mi reserva');
    expect(es.emails.directions).toBe('Cómo llegar');
    expect(es.emails.icsTitle('La Taberna')).toBe('Reserva en La Taberna');
    expect(es.partyOption(1)).toBe('1 persona');
    expect(es.partyOption(4)).toBe('4 personas');
  });
});
