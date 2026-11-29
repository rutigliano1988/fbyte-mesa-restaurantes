import { describe, expect, it } from 'vitest';
import { getBookingMessages } from '@/lib/i18n/booking';
import { bookingDetailsSchema, bookingRequestSchema, fieldCodes, modifyRequestSchema, slotsRequestSchema } from './schemas';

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
});
