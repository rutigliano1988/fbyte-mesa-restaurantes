import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/actions/reservations', () => ({ retryEmail: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { ReservationEmails } = await import('./ReservationEmails');

const at = Date.parse('2030-06-14T19:00:00Z');

describe('historial de emails de la reserva', () => {
  it('tipo, estado y fecha; si falló, el aviso y «Reintentar» (no en modo soporte)', () => {
    const emails = [
      { id: 'a', kind: 'customer_confirmed' as const, status: 'sent' as const, createdMs: at, sentMs: at },
      { id: 'b', kind: 'customer_reminder' as const, status: 'failed' as const, createdMs: at, sentMs: null },
    ];
    const html = renderToStaticMarkup(<ReservationEmails restaurantId="r" emails={emails} timeZone="Europe/Madrid" readOnly={false} />);
    expect(html).toContain('Confirmación (al cliente)');
    expect(html).toContain('Enviado el Viernes 14/06/2030, 21:00');
    expect(html).toContain('No pudimos enviar el email de recordatorio al cliente.');
    expect(html).toContain('aria-label="Reintentar: Recordatorio (al cliente)"');
    expect(html.match(/Reintentar<\/button>/g)).toHaveLength(1);
    const support = renderToStaticMarkup(<ReservationEmails restaurantId="r" emails={emails} timeZone="Europe/Madrid" readOnly />);
    expect(support).not.toContain('Reintentar');
  });

  it('sin emails, lo dice', () => {
    expect(renderToStaticMarkup(<ReservationEmails restaurantId="r" emails={[]} timeZone="Europe/Madrid" readOnly={false} />)).toContain(
      'Esta reserva no ha enviado ningún email.',
    );
  });
});
