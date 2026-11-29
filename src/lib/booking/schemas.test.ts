import { describe, expect, it } from 'vitest';
import { getBookingMessages } from '@/lib/i18n/booking';
import { BOOKING_FIELD_ERRORS } from '@/lib/i18n/booking';
import { LOCALES } from '@/lib/i18n/locales';
import { bookingDetailsSchema, bookingRequestSchema, cancelRequestSchema, fieldCodes, modifyRequestSchema, slotsRequestSchema } from './schemas';

const details = { name: ' Ana García ', email: ' Ana@Example.com ', phone: '612 34 56 78', notes: '  ', privacy: true, marketing: false };

describe('esquemas del formulario público', () => {
  it('normaliza nombre, email (minúsculas), teléfono (E.164) y notas vacías', () => {
    expect(bookingDetailsSchema.parse(details)).toEqual({
      name: 'Ana García',
      email: 'ana@example.com',
      phone: '+34612345678',
      notes: null,
      privacy: true,
      marketing: false,
    });
    expect(bookingDetailsSchema.parse({ ...details, phone: '+44 20 7946 0958' }).phone).toBe('+442079460958');
  });

  it('errores por campo como códigos, que se traducen en cada idioma', () => {
    const r = bookingDetailsSchema.safeParse({ name: '', email: 'sin-arroba', phone: '123', notes: 'x'.repeat(501), privacy: false, marketing: false });
    expect(r.success).toBe(false);
    const codes = r.success ? {} : fieldCodes(r.error);
    expect(codes).toEqual({ name: 'nameRequired', email: 'emailInvalid', phone: 'phoneInvalid', notes: 'notesTooLong', privacy: 'privacyRequired' });
    expect(getBookingMessages('en').fields[codes.privacy!]).toBe('To book you need to accept the privacy information.');
    const empty = bookingDetailsSchema.safeParse({ ...details, phone: '' });
    expect(empty.success ? {} : fieldCodes(empty.error)).toEqual({ phone: 'phoneRequired' });
  });

  it('alta: personas 1–50, instante ISO, zona uuid o nada, idioma de la web y dirección válida', () => {
    const ok = {
      ...details,
      slug: 'la-taberna',
      date: '2030-06-14',
      partySize: 2,
      startsAt: '2030-06-14T19:00:00.000Z',
      zoneId: null,
      locale: 'ca',
      turnstileToken: 'tok',
    };
    expect(bookingRequestSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ partySize: 0 }, { partySize: 51 }, { partySize: 2.5 }, { startsAt: 'mañana' }, { zoneId: 'x' }, { locale: 'pt' }, { slug: 'A B' }]) {
      expect(bookingRequestSchema.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('horas de un día y cambios con el token', () => {
    expect(slotsRequestSchema.safeParse({ slug: 'la-taberna', date: '2030-06-14', partySize: 4, zoneId: null, token: null }).success).toBe(true);
    const bad = slotsRequestSchema.safeParse({ slug: 'la-taberna', date: '2030-02-31', partySize: 4, zoneId: null, token: null });
    expect(bad.success ? {} : fieldCodes(bad.error)).toEqual({ date: 'pickDate' });
    expect(modifyRequestSchema.safeParse({ slug: 'la-taberna', token: 't'.repeat(43), date: '2030-06-14', partySize: 3, startsAt: '2030-06-14T19:00:00Z', zoneId: null }).success).toBe(true);
  });

  const codesOf = (over: Record<string, unknown>) => {
    const r = bookingDetailsSchema.safeParse({ ...details, ...over });
    return r.success ? {} : fieldCodes(r.error);
  };
  const big = {
    slug: 'la-taberna',
    date: '2030-06-14',
    partySize: 2,
    startsAt: '2030-06-14T19:00:00.000Z',
    zoneId: null,
    locale: 'es',
    turnstileToken: 'tok',
  };

  it('nombre: largo, caracteres de control y solo invisibles', () => {
    expect(codesOf({ name: 'a'.repeat(121) })).toEqual({ name: 'nameTooLong' });
    expect(bookingDetailsSchema.safeParse({ ...details, name: 'a'.repeat(120) }).success).toBe(true);
    for (const name of ['Ana\u0000', 'Ana\u0007', 'A\nna', 'Ana\ud800', '\u200b', '---', '  ']) {
      expect(codesOf({ name }), JSON.stringify(name)).toEqual({ name: 'nameRequired' });
    }
    expect(bookingDetailsSchema.safeParse({ ...details, name: 'José 2' }).success).toBe(true);
  });

  it('email: límites y caracteres de control', () => {
    const local = (n: number) => `${'a'.repeat(n - '@e.es'.length)}@e.es`;
    expect(bookingDetailsSchema.safeParse({ ...details, email: local(254) }).success).toBe(true);
    expect(codesOf({ email: local(255) })).toEqual({ email: 'emailInvalid' });
    expect(codesOf({ email: 'a\u0000b@example.com' })).toEqual({ email: 'emailInvalid' });
    expect(codesOf({ email: 'a b@example.com' })).toEqual({ email: 'emailInvalid' });
  });

  it('notas: límites, saltos de línea y tabulaciones sí, otros controles no', () => {
    expect(bookingDetailsSchema.safeParse({ ...details, notes: 'x'.repeat(500) }).success).toBe(true);
    expect(codesOf({ notes: 'x'.repeat(501) })).toEqual({ notes: 'notesTooLong' });
    expect(bookingDetailsSchema.parse({ ...details, notes: 'Sin gluten\nTrona\tgracias' }).notes).toBe('Sin gluten\nTrona\tgracias');
    for (const notes of ['a\u0000b', 'a\u0007b', 'a\u001bb', 'a\ud800b']) {
      expect(codesOf({ notes }), JSON.stringify(notes)).toEqual({ notes: 'notesInvalid' });
    }
    expect(bookingDetailsSchema.parse({ ...details, notes: undefined }).notes).toBeNull();
    expect(bookingDetailsSchema.parse({ ...details, notes: null }).notes).toBeNull();
  });

  it('privacidad ausente y marketing por defecto', () => {
    const sinPrivacidad: Record<string, unknown> = { ...details };
    delete sinPrivacidad.privacy;
    const r = bookingDetailsSchema.safeParse(sinPrivacidad);
    expect(r.success ? {} : fieldCodes(r.error)).toEqual({ privacy: 'privacyRequired' });
    const sinMarketing: Record<string, unknown> = { ...details };
    delete sinMarketing.marketing;
    expect(bookingDetailsSchema.parse(sinMarketing).marketing).toBe(false);
  });

  it('personas 1–50 con su código, y la hora con pickTime', () => {
    for (const partySize of [1, 50]) expect(bookingRequestSchema.safeParse({ ...details, ...big, partySize }).success).toBe(true);
    for (const partySize of [0, 51, 2.5, '2']) {
      const r = bookingRequestSchema.safeParse({ ...details, ...big, partySize });
      expect(r.success ? {} : fieldCodes(r.error), String(partySize)).toEqual({ partySize: 'partyInvalid' });
    }
    const t = bookingRequestSchema.safeParse({ ...details, ...big, startsAt: 'mañana' });
    expect(t.success ? {} : fieldCodes(t.error)).toEqual({ startsAt: 'pickTime' });
  });

  it('zona uuid válida, los 6 idiomas y el slug se normaliza', () => {
    const zoneId = '3f2b8c1e-5d4a-4b7e-9c10-1a2b3c4d5e6f';
    expect(bookingRequestSchema.safeParse({ ...details, ...big, zoneId }).success).toBe(true);
    for (const locale of LOCALES) expect(bookingRequestSchema.safeParse({ ...details, ...big, locale }).success, locale).toBe(true);
    expect(bookingRequestSchema.parse({ ...details, ...big, slug: ' La-Taberna ' }).slug).toBe('la-taberna');
  });

  it('cancelar y modificar exigen token no vacío', () => {
    expect(cancelRequestSchema.safeParse({ slug: 'la-taberna', token: 't'.repeat(43) }).success).toBe(true);
    expect(cancelRequestSchema.safeParse({ slug: 'la-taberna', token: '' }).success).toBe(false);
    expect(cancelRequestSchema.safeParse({ slug: 'la-taberna', token: 't'.repeat(65) }).success).toBe(false);
    expect(cancelRequestSchema.safeParse({ slug: 'A B', token: 'x' }).success).toBe(false);
    expect(modifyRequestSchema.safeParse({ slug: 'la-taberna', token: '', date: '2030-06-14', partySize: 3, startsAt: '2030-06-14T19:00:00Z', zoneId: null }).success).toBe(false);
    expect(slotsRequestSchema.safeParse({ slug: 'la-taberna', date: '2030-06-14', partySize: 4, zoneId: null, token: '' }).success).toBe(false);
  });

  it('fieldCodes ignora mensajes que no son códigos', () => {
    const r = bookingRequestSchema.safeParse({ ...details, ...big, slug: 'A B', turnstileToken: 5 });
    const codes = r.success ? {} : fieldCodes(r.error);
    for (const v of Object.values(codes)) expect(BOOKING_FIELD_ERRORS).toContain(v);
    expect(codes).not.toHaveProperty('slug');
  });
});
