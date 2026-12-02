import { describe, expect, it } from 'vitest';
import { fieldErrorsFrom } from '@/lib/forms';
import { customerFormSchema, readCustomerForm } from './validation';

const valid = { name: 'Ana García', phone: '612 34 56 78', email: ' Ana@Example.com ', notes: '', tags: [] as string[] };

function errors(input: Partial<typeof valid>) {
  const r = customerFormSchema.safeParse({ ...valid, ...input });
  return r.success ? {} : fieldErrorsFrom(r.error);
}

describe('formulario de la ficha del cliente', () => {
  it('normaliza: teléfono en E.164, email en minúsculas, vacíos a null y etiquetas en su orden sin repetir', () => {
    expect(customerFormSchema.parse({ ...valid, tags: ['problem', 'vip', 'vip'] })).toEqual({
      name: 'Ana García',
      phone: '+34612345678',
      email: 'ana@example.com',
      notes: null,
      tags: ['vip', 'problem'],
    });
    expect(customerFormSchema.parse({ ...valid, phone: ' ', email: '' })).toMatchObject({ phone: null, email: null });
    expect(customerFormSchema.parse({ ...valid, phone: '+33 6 12 34 56 78' }).phone).toBe('+33612345678');
  });

  it('notas: los saltos de línea de Windows quedan en \\n, se recortan y admiten tabulador', () => {
    expect(customerFormSchema.parse({ ...valid, notes: '  Mesa del fondo.\r\nSin gluten.\rOtra\tcosa. ' }).notes).toBe(
      'Mesa del fondo.\nSin gluten.\nOtra\tcosa.',
    );
    expect(customerFormSchema.parse({ ...valid, notes: 'x'.repeat(500) }).notes).toHaveLength(500);
  });

  it('mensajes junto a cada campo', () => {
    expect(errors({ name: '  ' })).toEqual({ name: 'Escribe su nombre.' });
    expect(errors({ name: 'x'.repeat(121) })).toEqual({ name: 'El nombre puede tener como mucho 120 caracteres.' });
    expect(errors({ name: 'Ana\u0007' })).toEqual({ name: 'El nombre lleva caracteres que no valen.' });
    expect(errors({ name: 'Ana‮odnum' })).toEqual({ name: 'El nombre lleva caracteres que no valen.' });
    expect(errors({ name: '​' })).toEqual({ name: 'El nombre lleva caracteres que no valen.' });
    expect(errors({ phone: '123' })).toEqual({ phone: 'Ese teléfono no parece correcto. Si es de fuera, empieza por + y el prefijo.' });
    expect(errors({ email: 'no-es-email' })).toEqual({ email: 'Ese email no parece correcto.' });
    expect(errors({ email: `${'x'.repeat(250)}@a.es` })).toEqual({ email: 'Ese email no parece correcto.' });
    expect(errors({ notes: 'x'.repeat(501) })).toEqual({ notes: 'Como mucho 500 caracteres.' });
    expect(errors({ notes: 'Hola\u0000' })).toEqual({ notes: 'Las notas llevan caracteres que no valen.' });
    expect(errors({ tags: ['oro'] })).toEqual({ tags: 'Elige las etiquetas de la lista.' });
  });

  it('lee el formulario (las etiquetas, todas las marcadas)', () => {
    const fd = new FormData();
    fd.append('name', 'Ana');
    fd.append('tags', 'vip');
    fd.append('tags', 'regular');
    expect(readCustomerForm(fd)).toEqual({ name: 'Ana', phone: '', email: '', notes: '', tags: ['vip', 'regular'] });
  });
});
