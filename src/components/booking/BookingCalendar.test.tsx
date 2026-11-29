import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getBookingMessages } from '@/lib/i18n/booking';
import { BookingCalendar } from './BookingCalendar';
import { SlotPicker } from './SlotPicker';

const m = getBookingMessages('es');

describe('calendario de la reserva online', () => {
  const html = renderToStaticMarkup(
    <BookingCalendar locale="es" m={m} openDates={['2030-06-14', '2030-06-15']} min="2030-06-13" max="2030-07-13" selected="2030-06-15" onSelect={() => {}} />,
  );

  it('un único punto de tabulación: el día elegido', () => {
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toMatch(/data-date="2030-06-15" tabindex="0" aria-pressed="true"/);
  });

  it('los días cerrados siguen siendo botones con foco, pero aria-disabled y con «no disponible»', () => {
    expect(html).toMatch(/data-date="2030-06-16" tabindex="-1" aria-pressed="false" aria-disabled="true"/);
    expect(html).toContain('domingo, 16 de junio de 2030, no disponible');
    expect(html).not.toMatch(/<button[^>]* disabled=""/);
  });

  it('el nombre accesible empieza por el número que se ve; mes y días de la semana en el idioma', () => {
    expect(html).toContain('14<span class="sr-only">, viernes, 14 de junio de 2030</span>');
    expect(html).toContain('junio de 2030');
    expect(html).toContain('title="lunes"');
    expect(html).toContain('<span class="sr-only">Mes anterior</span>');
  });
});

describe('horas', () => {
  it('agrupadas por servicio; las completas aria-disabled con «completa»', () => {
    const html = renderToStaticMarkup(
      <SlotPicker
        groups={[
          {
            serviceKey: '1200',
            serviceName: 'Cena',
            slots: [
              { minute: 1200, startMs: 1, label: '20:00', available: true },
              { minute: 1230, startMs: 2, label: '20:30', available: false },
            ],
          },
        ]}
        selected={1}
        takenLabel={m.timeTaken}
        onSelect={() => {}}
      />,
    );
    expect(html).toContain('<legend class="mb-1 font-semibold">Cena</legend>');
    expect(html).toMatch(/aria-pressed="true"[^>]*>20:00</);
    expect(html).toMatch(/aria-pressed="false" aria-disabled="true"[^>]*>20:30<span class="sr-only">, completa<\/span>/);
  });
});
