import { describe, expect, it } from 'vitest';
import { fromHeader, senderName } from './sender';

describe('remitente de los emails de reservas', () => {
  it('«<Restaurante> vía Mesa»', () => {
    expect(senderName('La Taberna de Pepe')).toBe('La Taberna de Pepe vía Mesa');
    expect(fromHeader(senderName('La Taberna'), 'reservas@fbytesolutions.com')).toBe('"La Taberna vía Mesa" <reservas@fbytesolutions.com>');
  });

  it('sin comillas, ángulos, barras ni caracteres de control; con comas y acentos', () => {
    expect(senderName('Casa "Paco" <bar>\\')).toBe('Casa Paco bar vía Mesa');
    expect(senderName('Bar\r\nBcc: x@y.com')).toBe('Bar Bcc: x@y.com vía Mesa');
    expect(senderName('L’Àpat, «el bo»\u200b')).toBe('L’Àpat, el bo vía Mesa');
  });

  it('fromHeader también sanea el nombre y se recorta por puntos de código', () => {
    expect(fromHeader('A"B\\C', 'x@y.com')).toBe('"ABC" <x@y.com>');
    expect(senderName('😀'.repeat(70))).toBe(`${'😀'.repeat(60)} vía Mesa`);
  });

  it('nombres larguísimos se recortan; vacío, solo el producto', () => {
    expect(senderName('x'.repeat(100))).toBe(`${'x'.repeat(60)} vía Mesa`);
    expect(senderName(' "" ')).toBe('Mesa');
  });
});
