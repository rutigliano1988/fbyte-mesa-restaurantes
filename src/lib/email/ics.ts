/** Archivo .ics propio (RFC 5545), sin librería: un evento con las horas en UTC. */
export type IcsEvent = {
  uid: string;
  startMs: number;
  endMs: number;
  /** DTSTAMP: cuándo se genera. */
  nowMs: number;
  sequence: number;
  summary: string;
  location?: string | null;
  description?: string | null;
  url?: string | null;
};

/** Texto de una propiedad: barra invertida, punto y coma, coma y saltos de línea escapados. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

const encoder = new TextEncoder();

/** Quita caracteres de control (también CR y LF): no pueden colar líneas nuevas en el archivo. */
function stripControl(value: string): string {
  return value.replace(/\p{Cc}/gu, '');
}

/** Líneas de como mucho 75 octetos (UTF-8); las siguientes empiezan por un espacio. No parte un carácter. */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** 2030-06-14T19:00:00Z → '20300614T190000Z'. */
export function icsDate(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** SEQUENCE a partir de la última modificación de la reserva: segundos desde el 1/1/2026 (sube con cada cambio). */
export function icsSequence(updatedAtMs: number): number {
  return Math.max(0, Math.floor((updatedAtMs - Date.UTC(2026, 0, 1)) / 1000));
}

export function buildIcs(e: IcsEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FByte Solutions//Mesa//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${stripControl(e.uid)}@mesa`,
    `DTSTAMP:${icsDate(e.nowMs)}`,
    `DTSTART:${icsDate(e.startMs)}`,
    `DTEND:${icsDate(e.endMs)}`,
    `SEQUENCE:${e.sequence}`,
    `SUMMARY:${escapeIcsText(e.summary)}`,
    ...(e.location ? [`LOCATION:${escapeIcsText(e.location)}`] : []),
    ...(e.description ? [`DESCRIPTION:${escapeIcsText(e.description)}`] : []),
    ...(e.url ? [`URL:${stripControl(e.url)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
