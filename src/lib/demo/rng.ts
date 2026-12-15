import { createHash } from 'node:crypto';

/** Generador pseudoaleatorio con semilla: la misma semilla da siempre la misma serie. */
export type Rng = {
  /** Número en [0, 1). */
  next(): number;
  /** Entero entre min y max, los dos incluidos. */
  int(min: number, max: number): number;
  /** true con probabilidad p. */
  chance(p: number): boolean;
  /** Un elemento al azar (la lista no puede estar vacía). */
  pick<T>(items: readonly T[]): T;
  /** Un valor según su peso: [['a', 1], ['b', 3]] elige «b» tres veces más que «a». Peso 0 = nunca. */
  weighted<T>(entries: readonly (readonly [T, number])[]): T;
};

/** mulberry32: pequeño, rápido y suficiente para datos de demostración (no para nada de seguridad). */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new Error('pick: lista vacía');
      return items[Math.floor(next() * items.length)];
    },
    weighted<T>(entries: readonly (readonly [T, number])[]): T {
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let r = next() * total;
      for (const [value, weight] of entries) {
        if (weight <= 0) continue;
        r -= weight;
        if (r < 0) return value;
      }
      return entries.filter(([, w]) => w > 0).at(-1)![0];
    },
  };
}

/** Semilla de una fecha: '2026-12-14' → 20261214. */
export function seedFor(date: string): number {
  return Number(date.replaceAll('-', ''));
}

/** Ids estables con forma de UUID v4: sha256(`${base}:${n}`) para n = 0, 1, 2… Mismo base, misma serie. */
export function idFactory(base: string): () => string {
  let n = 0;
  return () => {
    const h = createHash('sha256').update(`${base}:${n++}`).digest('hex');
    const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
}
