import { describe, expect, it } from 'vitest';
import { zonedTimeToUtc } from '@/lib/reservations/time';
import { buildIcs, escapeIcsText, foldIcsLine, icsDate, icsSequence } from './ics';

const event = {
  uid: '11111111-1111-4111-8111-111111111111',
  startMs: Date.parse('2030-06-14T19:00:00Z'),
  endMs: Date.parse('2030-06-14T20:30:00Z'),
  nowMs: Date.parse('2030-06-01T08:00:00Z'),
  sequence: 3,
  summary: 'Reserva en La Taberna, de Pepe',
  location: 'Calle Mayor 1; 28013 Madrid',
  description: 'Mesa para 2\nGestionar: https://mesa.test/x',
  url: 'https://mesa.test/la-taberna/reserva/tok?lang=es',
};

describe('.ics', () => {
  it('evento PUBLISH con UID, horas en UTC y SEQUENCE, en líneas CRLF', () => {
    const ics = buildIcs(event);
    expect(ics.endsWith('\r\n')).toBe(true);
    const lines = ics.split('\r\n');
    expect(lines.slice(0, 6)).toEqual(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FByte Solutions//Mesa//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT']);
    expect(lines).toContain('UID:11111111-1111-4111-8111-111111111111@mesa');
    expect(lines).toContain('DTSTART:20300614T190000Z');
    expect(lines).toContain('DTEND:20300614T203000Z');
    expect(lines).toContain('DTSTAMP:20300601T080000Z');
    expect(lines).toContain('SEQUENCE:3');
    expect(lines).toContain('SUMMARY:Reserva en La Taberna\\, de Pepe');
    expect(lines).toContain('LOCATION:Calle Mayor 1\\; 28013 Madrid');
    expect(ics).toContain('DESCRIPTION:Mesa para 2\\nGestionar: https://mesa.test/x');
    expect(lines.at(-2)).toBe('END:VCALENDAR');
  });

  it('sin dirección ni descripción no salen esas líneas', () => {
    const ics = buildIcs({ ...event, location: null, description: null, url: null });
    expect(ics).not.toMatch(/LOCATION|DESCRIPTION|URL:/);
  });

  it('escapa barras, puntos y coma, comas y saltos de línea', () => {
    expect(escapeIcsText('a\\b;c,d\r\ne\nf')).toBe('a\\\\b\\;c\\,d\\ne\\nf');
  });

  it('escapa el punto y coma con dos caracteres y limpia controles de uid y url', () => {
    expect(escapeIcsText(';')).toHaveLength(2);
    const ics = buildIcs({ ...event, uid: 'a\r\nb', url: 'https://x.test/\r\nBEGIN:VEVENT' });
    expect(ics).toContain('UID:ab@mesa\r\n');
    expect(ics).toContain('URL:https://x.test/BEGIN:VEVENT\r\n');
  });

  it('pliega con emojis de 4 octetos en el límite sin partirlos', () => {
    const line = `SUMMARY:${'😀'.repeat(40)}`;
    const parts = foldIcsLine(line).split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(line);
  });

  it('pliega a 75 octetos sin partir caracteres de varios bytes', () => {
    const line = `SUMMARY:${'á'.repeat(60)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(line);
    expect(foldIcsLine('corta')).toBe('corta');
  });

  it('horas en UTC también los días de cambio de hora y en Canarias', () => {
    // 28/03/2027 a las 13:00 en Madrid ya es horario de verano (UTC+2).
    expect(icsDate(zonedTimeToUtc('2027-03-28', 780, 'Europe/Madrid'))).toBe('20270328T110000Z');
    // 31/10/2027 a las 13:00 en Madrid vuelve a UTC+1.
    expect(icsDate(zonedTimeToUtc('2027-10-31', 780, 'Europe/Madrid'))).toBe('20271031T120000Z');
    // En Canarias, una hora menos que en la Península.
    expect(icsDate(zonedTimeToUtc('2027-06-14', 1260, 'Atlantic/Canary'))).toBe('20270614T200000Z');
  });

  it('SEQUENCE sube con cada modificación', () => {
    expect(icsSequence(Date.UTC(2026, 0, 1))).toBe(0);
    expect(icsSequence(Date.UTC(2026, 0, 1, 0, 0, 10))).toBe(10);
    expect(icsSequence(Date.parse('2030-06-01T08:00:01Z'))).toBeGreaterThan(icsSequence(Date.parse('2030-06-01T08:00:00Z')));
  });
});
