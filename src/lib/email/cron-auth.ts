import { createHash, timingSafeEqual } from 'node:crypto';

/** ¿La cabecera es «Bearer <secreto>»? Compara en tiempo constante (las huellas tienen siempre la misma longitud). */
export function bearerMatches(header: string | null, secret: string): boolean {
  const match = /^Bearer (.+)$/.exec(header ?? '');
  if (!match) return false;
  const a = createHash('sha256').update(match[1]).digest();
  const b = createHash('sha256').update(secret).digest();
  return timingSafeEqual(a, b);
}
