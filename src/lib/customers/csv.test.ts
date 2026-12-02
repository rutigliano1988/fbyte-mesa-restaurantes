import { describe, expect, it } from 'vitest';
import { CSV_HEADER, csvField, csvFileName, customersCsv, type CsvCustomer } from './csv';

const ana: CsvCustomer = {
  name: 'Ana Núñez',
  email: 'ana@example.com',
  phone: '+34612345678',
  marketingOptInMs: Date.parse('2026-03-29T22:30:00Z'),
  visitsCount: 3,
  lastVisitMs: Date.parse('2026-11-30T20:00:00Z'),
};

describe('CSV de clientes con consentimiento comercial', () => {
  it('UTF-8 con BOM, punto y coma, cabecera en castellano y fechas dd/mm/aaaa en la zona del restaurante', () => {
    const csv = customersCsv([ana], 'Europe/Madrid');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Nombre;Email;Teléfono;Fecha del consentimiento;Visitas;Última visita',
      'Ana Núñez;ana@example.com;612 34 56 78;30/03/2026;3;30/11/2026',
      '',
    ]);
    expect(customersCsv([ana], 'Atlantic/Canary')).toContain(';29/03/2026;');
    expect(new TextEncoder().encode(csv).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
  });

  it('sin clientes, solo la cabecera; sin teléfono, email o visitas, campos vacíos', () => {
    expect(customersCsv([], 'Europe/Madrid')).toBe(`﻿${CSV_HEADER.join(';')}\r\n`);
    const row = customersCsv([{ ...ana, email: null, phone: null, marketingOptInMs: null, visitsCount: 0, lastVisitMs: null }], 'Europe/Madrid');
    expect(row.split('\r\n')[1]).toBe('Ana Núñez;;;;0;');
  });

  it('escapa las fórmulas (=, +, -, @, tabulador) y pone entre comillas lo que lleva ; " o saltos de línea', () => {
    expect(csvField('=HYPERLINK("http://malo")')).toBe(`"'=HYPERLINK(""http://malo"")"`);
    expect(csvField('+34 600')).toBe(`'+34 600`);
    expect(csvField('-2+3')).toBe(`'-2+3`);
    expect(csvField('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(csvField('\tcmd')).toBe(`'\tcmd`);
    expect(csvField('García; hijo')).toBe('"García; hijo"');
    expect(csvField('Dice "hola"')).toBe('"Dice ""hola"""');
    expect(csvField('Uno\nDos')).toBe('"Uno\nDos"');
    expect(csvField('Ana-María')).toBe('Ana-María');
    // Un teléfono extranjero empieza por +: también se protege.
    expect(customersCsv([{ ...ana, phone: '+447700900123' }], 'Europe/Madrid').split('\r\n')[1]).toContain(`;'+44 7700 900123;`);
  });

  it('nombre del archivo', () => {
    expect(csvFileName('la-taberna', '2026-12-02')).toBe('clientes-la-taberna-2026-12-02.csv');
  });
});
