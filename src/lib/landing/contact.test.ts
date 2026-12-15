import { describe, expect, it } from 'vitest';
import { BRAND } from '@/config/brand';
import { contactLinks, mailtoHref, whatsappHref } from './contact';

describe('enlaces de contacto de la portada', () => {
  it('WhatsApp: solo cifras; un móvil español sin prefijo lleva el 34; el mensaje va codificado', () => {
    expect(whatsappHref('+34 600 00 00 00', 'Hola, ¿qué tal?')).toBe('https://wa.me/34600000000?text=Hola%2C%20%C2%BFqu%C3%A9%20tal%3F');
    expect(whatsappHref('600000000', 'Hola')).toBe('https://wa.me/34600000000?text=Hola');
    expect(whatsappHref('', 'Hola')).toBeNull();
    expect(whatsappHref('12345', 'Hola')).toBeNull();
  });

  it('email: mailto con el asunto codificado; si no es un email, nada', () => {
    expect(mailtoHref(' hola@fbytesolutions.com ', 'Quiero saber más')).toBe('mailto:hola@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s');
    expect(mailtoHref('', 'x')).toBeNull();
    expect(mailtoHref('hola@', 'x')).toBeNull();
  });

  it('con los dos datos, primero WhatsApp y luego el email, con sus textos', () => {
    expect(contactLinks({ whatsapp: '600000000', email: 'hola@fbytesolutions.com' })).toEqual([
      { kind: 'whatsapp', label: 'Escríbenos por WhatsApp', href: 'https://wa.me/34600000000?text=Hola%2C%20me%20interesa%20Mesa%20para%20mi%20restaurante.' },
      { kind: 'email', label: 'Escríbenos un email', href: 'mailto:hola@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s%20de%20Mesa' },
    ]);
  });

  it('un dato vacío no da enlace; los dos vacíos, ninguno', () => {
    expect(contactLinks({ whatsapp: '', email: 'hola@fbytesolutions.com' }).map((l) => l.kind)).toEqual(['email']);
    expect(contactLinks({ whatsapp: '600000000', email: '' }).map((l) => l.kind)).toEqual(['whatsapp']);
    expect(contactLinks({ whatsapp: '', email: '' })).toEqual([]);
  });
});

describe('contacto de FByte en la portada', () => {
  it('WhatsApp al +34 621 328 110 y email a info@fbytesolutions.com', () => {
    expect(BRAND.contact).toEqual({ whatsapp: '+34 621 328 110', email: 'info@fbytesolutions.com' });
    expect(contactLinks(BRAND.contact).map((l) => l.href)).toEqual([
      'https://wa.me/34621328110?text=Hola%2C%20me%20interesa%20Mesa%20para%20mi%20restaurante.',
      'mailto:info@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s%20de%20Mesa',
    ]);
  });
});
