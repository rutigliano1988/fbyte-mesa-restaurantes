import { describe, expect, it } from 'vitest';
import { createRng, idFactory, seedFor } from './rng';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('generador con semilla', () => {
  it('la misma semilla da la misma serie; otra semilla, otra', () => {
    const a = createRng(20261214);
    const b = createRng(20261214);
    const c = createRng(20261215);
    const sa = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(sa);
    expect(sa.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it('int incluye los dos extremos y no se sale', () => {
    const r = createRng(1);
    const seen = new Set(Array.from({ length: 2000 }, () => r.int(3, 6)));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('weighted nunca elige un peso 0 y pick no acepta una lista vacía', () => {
    const r = createRng(7);
    const picks = new Set(Array.from({ length: 500 }, () => r.weighted([['a', 1], ['b', 0], ['c', 3]] as const)));
    expect(picks.has('b')).toBe(false);
    expect(picks.has('a') && picks.has('c')).toBe(true);
    expect(() => r.pick([])).toThrow('pick: lista vacía');
  });

  it('seedFor convierte la fecha en número', () => {
    expect(seedFor('2026-12-14')).toBe(20261214);
  });

  it('idFactory da UUID v4 estables y distintos', () => {
    const a = idFactory('base');
    const b = idFactory('base');
    const ids = Array.from({ length: 1000 }, () => a());
    expect(ids.every((id) => UUID_V4.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(1000);
    expect(b()).toBe(ids[0]);
    expect(idFactory('otra')()).not.toBe(ids[0]);
  });
});
