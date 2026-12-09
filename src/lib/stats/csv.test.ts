import { describe, expect, it } from 'vitest';
import { excelCsv } from '@/lib/customers/csv';
import { sampleStats } from './fixtures';
import { STATS_CSV_HEADER, statsCsv, statsCsvFileName } from './csv';

describe('CSV de estadísticas', () => {
  it('una fila por día con fecha dd/mm/aaaa, reservas, comensales, canceladas, no-shows, origen y visitas a la carta', () => {
    const csv = statsCsv(sampleStats().byDay);
    expect(new TextEncoder().encode(csv).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Fecha;Reservas;Comensales;Canceladas;No-shows;Online;Teléfono;Walk-in;Visitas a la carta',
      '07/12/2026;4;12;1;0;2;1;1;10',
      '08/12/2026;3;10;0;1;1;2;0;0',
      '09/12/2026;5;18;1;0;3;1;1;5',
      '',
    ]);
  });

  it('sin días, solo la cabecera (la de «No-shows» no se toma por fórmula: no empieza por «-»)', () => {
    expect(statsCsv([])).toBe(`\uFEFF${STATS_CSV_HEADER.join(';')}\r\n`);
  });

  it('excelCsv (el del CSV de clientes) protege cada campo, también la cabecera', () => {
    expect(excelCsv(['=Total', 'Notas'], [['-3', 'Uno; dos']])).toBe(`\uFEFF'=Total;Notas\r\n'-3;"Uno; dos"\r\n`);
  });

  it('nombre del archivo con el slug y las dos fechas', () => {
    expect(statsCsvFileName('la-taberna', '2026-12-01', '2026-12-09')).toBe('estadisticas-la-taberna-2026-12-01-2026-12-09.csv');
  });
});
