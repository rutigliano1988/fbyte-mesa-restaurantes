import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/lib/i18n/locales';
import { RESERVATION_STATUSES } from '@/lib/reservations/codes';
import { BOOKING_ERRORS, BOOKING_FIELD_ERRORS, BOOKING_MESSAGES, getBookingMessages } from './index';

/**
 * Todos los textos de un objeto de mensajes (las funciones, con datos de ejemplo). `ref` es el mismo
 * objeto en castellano: de él sale el número de parámetros, que tiene que ser el mismo en cada idioma.
 */
function texts(value: unknown, ref: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value === 'function') {
    const fn = value as (...a: unknown[]) => unknown;
    if (typeof ref !== 'function') throw new Error(`${path}: en castellano no es una función`);
    if (fn.length !== ref.length) throw new Error(`${path}: ${fn.length} parámetros, en castellano ${ref.length}`);
    // Un valor centinela distinto por parámetro: cada uno tiene que aparecer en el texto.
    const sentinels = Array.from({ length: ref.length }, (_, i) => `__P${i}__`);
    const text = String(fn(...sentinels));
    for (const s of sentinels) if (!text.includes(s)) throw new Error(`${path}: falta ${s} en «${text}»`);
    return [[path, text]];
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) =>
      texts(v, (ref as Record<string, unknown> | undefined)?.[k], path ? `${path}.${k}` : k),
    );
  }
  return [];
}

describe('textos de la reserva online', () => {
  it('los seis idiomas, con las mismas claves y sin textos vacíos', () => {
    expect(Object.keys(BOOKING_MESSAGES).sort()).toEqual([...LOCALES].sort());
    const keys = texts(BOOKING_MESSAGES.es, BOOKING_MESSAGES.es).map(([k]) => k);
    for (const locale of LOCALES) {
      const all = texts(getBookingMessages(locale), BOOKING_MESSAGES.es);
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
    expect(es.errors.tooManyChanges).toBe('Has hecho demasiados cambios hoy en esta reserva. Si necesitas cambiar algo más, llama al restaurante.');
    expect(es.errors.turnstile).toBe('No hemos podido comprobar que no eres un robot. Vuelve a intentarlo.');
    expect(es.groupNotice(8)).toBe('Para grupos de más de 8 personas enviamos una solicitud al restaurante.');
    expect(es.emailSent('ana@example.com')).toBe('Te hemos enviado un email a ana@example.com.');
    expect(es.callToChange('910 00 00 00')).toBe('Para cambiar algo, llama al restaurante: 910 00 00 00.');
    expect(es.emails.manage).toBe('Gestionar mi reserva');
    expect(es.emails.directions).toBe('Cómo llegar');
    expect(es.emails.icsTitle('La Taberna')).toBe('Reserva en La Taberna');
    expect(es.partyOption(1)).toBe('1 persona');
    expect(es.partyOption(4)).toBe('4 personas');
    expect(es.modifiedPendingNotice).toBe('Hemos guardado el cambio. El restaurante tiene que confirmarlo: te avisaremos por email.');
    expect(es.nothingChanged).toBe('No has cambiado nada.');
    expect(es.newTab).toBe('(se abre en una pestaña nueva)');
  });

  it('ningún texto de la reserva ni de sus emails pide alergias (datos de salud: se tratan en persona)', () => {
    for (const locale of LOCALES) {
      for (const [key, text] of texts(getBookingMessages(locale), BOOKING_MESSAGES.es)) {
        expect(text, `${locale}.${key}`).not.toMatch(/alerg|allerg|al·lèrg/i);
      }
    }
    expect(getBookingMessages('es').notesHint).toBe('Una trona, una celebración…');
  });

  it('la hora «01:» lleva el artículo en singular (es, ca, it) y en alemán lleva «Uhr»', () => {
    expect(getBookingMessages('es').changeUntil('el lunes', '01:00')).toContain('a la 01:00');
    expect(getBookingMessages('es').changeUntil('el lunes', '13:00')).toContain('a las 13:00');
    expect(getBookingMessages('ca').changeUntil('lunes', '01:30')).toContain('a la 01:30');
    expect(getBookingMessages('ca').changeUntil('lunes', '21:00')).toContain('a les 21:00');
    expect(getBookingMessages('it').changeUntil('lunedì', '01:00')).toContain('all’01:00');
    expect(getBookingMessages('it').changeUntil('lunedì', '21:00')).toContain('alle 21:00');
    expect(getBookingMessages('de').changeUntil('Montag', '21:00')).toContain('um 21:00 Uhr');
  });
});
