import { render } from '@react-email/components';
import { describe, expect, it } from 'vitest';
import { SAMPLE_OUTBOX_DATA } from './fixtures';
import { outboxEmailDataSchema } from './outbox-data';
import { buildOutboxEmail } from './outbox-email';

const ctx = { site: 'https://mesa.test', manageUrl: 'https://mesa.test/la-taberna/reserva/TOK?lang=en', mediaUrl: (p: string) => `https://cdn.test/${p}`, nowMs: Date.parse('2030-06-01T09:00:00Z') };
/** El adjunto como texto: tiene que ser un Buffer (Resend manda los string tal cual y su API los lee como base64). */
const icsText = (content: unknown): string => {
  expect(Buffer.isBuffer(content)).toBe(true);
  return (content as Buffer).toString('utf8');
};
const parse = (over: Record<string, unknown> = {}) => {
  const d = outboxEmailDataSchema.parse({ ...SAMPLE_OUTBOX_DATA, ...over });
  return { ...d, to: d.to as string };
};

describe('email de la cola', () => {
  it('al comensal: en su idioma, reply-to del restaurante y reserva.ics con el enlace', async () => {
    const email = buildOutboxEmail(parse(), ctx);
    expect(email.to).toBe('ana@example.com');
    expect(email.subject).toBe('Booking confirmed at La Taberna');
    expect(email.replyTo).toBe('hola@lataberna.es');
    expect(email.attachments).toHaveLength(1);
    const ics = email.attachments?.[0];
    expect(ics?.filename).toBe('reserva.ics');
    expect(ics?.contentType).toBe('text/calendar; charset=utf-8; method=PUBLISH');
    const text = icsText(ics?.content);
    expect(text.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(text).toContain('SUMMARY:Booking at La Taberna');
    expect(text).toContain('LOCATION:Calle Mayor 1\\, 28013 Madrid');
    expect(text).toContain('DTSTART:20300614T190000Z');
    const html = await render(email.react);
    expect(html).toContain('https://cdn.test/22222222-2222-4222-8222-222222222222/logo-a.webp');
    expect(html).toContain('https://mesa.test/la-taberna/reserva/TOK?lang=en');
  });

  it('cancelación o rechazo: sin .ics; sin email del restaurante, el de avisos', () => {
    const cancelled = buildOutboxEmail(
      parse({ kind: 'customer_cancelled', restaurant: { ...SAMPLE_OUTBOX_DATA.restaurant, contact_email: null, notification_email: 'avisos@lataberna.es' } }),
      ctx,
    );
    expect(cancelled.attachments).toBeUndefined();
    expect(cancelled.replyTo).toBe('avisos@lataberna.es');
  });

  it('al restaurante: en castellano, botón al panel y el contacto de la reserva (también de reply-to)', async () => {
    // La ficha es la de Ana (ana@example.com), pero en esta reserva escribió otro email: manda el de la reserva.
    const reservation = { ...SAMPLE_OUTBOX_DATA.reservation, contact_email: 'ana.reserva@example.com' };
    const email = buildOutboxEmail(parse({ kind: 'restaurant_new', to: 'hola@lataberna.es', reservation }), ctx);
    expect(email.to).toBe('hola@lataberna.es');
    expect(email.subject).toBe('Nueva reserva online: Ana García, viernes, 14 de junio a las 21:00 (2 personas)');
    expect(email.replyTo).toBe('ana.reserva@example.com');
    expect(email.attachments).toBeUndefined();
    const html = await render(email.react);
    expect(html).toContain('https://mesa.test/panel/22222222-2222-4222-8222-222222222222/reservas/11111111-1111-4111-8111-111111111111');
    expect(html).toContain('ana.reserva@example.com');
    expect(html).not.toContain('ana@example.com');
  });

  it('reserva.ics: en modificada y recordatorio; no en pendiente, rechazada ni cancelada', () => {
    for (const kind of ['customer_confirmed', 'customer_modified', 'customer_reminder']) {
      expect(buildOutboxEmail(parse({ kind }), ctx).attachments?.[0]?.filename, kind).toBe('reserva.ics');
    }
    for (const kind of ['customer_pending', 'customer_rejected', 'customer_cancelled']) {
      expect(buildOutboxEmail(parse({ kind }), ctx).attachments, kind).toBeUndefined();
    }
  });

  it('la misma fila da el mismo .ics byte a byte (también tras pasar a base64, como lo manda Resend)', () => {
    const a: unknown = buildOutboxEmail(parse(), ctx).attachments?.[0].content;
    const b: unknown = buildOutboxEmail(parse(), { ...ctx }).attachments?.[0].content;
    const text = icsText(a);
    expect(icsText(b)).toBe(text);
    expect(text).toContain('DTSTAMP:20300601T090000Z');
    // Resend codifica los Buffer en base64 y su API los descodifica: sale el mismo calendario.
    const sent = Buffer.from((a as Buffer).toString('base64'), 'base64').toString('utf8');
    expect(sent).toBe(text);
    expect(sent.startsWith('BEGIN:VCALENDAR')).toBe(true);
  });
});
