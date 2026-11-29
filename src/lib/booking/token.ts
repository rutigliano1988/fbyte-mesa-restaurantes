import 'server-only';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { manageTokenSecret } from '@/lib/env';

/** Un token del enlace: 43 caracteres base64url (HMAC-SHA256 sin relleno). */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** token = base64url(HMAC-SHA256(secreto, 'reservation:' + id)). Siempre el mismo para la misma reserva. */
export function manageTokenWith(secret: string, reservationId: string): string {
  return createHmac('sha256', secret).update(`reservation:${reservationId}`).digest('base64url');
}

/** Lo único que guarda la BD: hex(sha256(token)). */
export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isTokenShape(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/** Token del enlace de una reserva, con MANAGE_TOKEN_SECRET. */
export function manageToken(reservationId: string): string {
  return manageTokenWith(manageTokenSecret(), reservationId);
}

/** Id nuevo (lo pone la app) con su token y la huella que se guarda. */
export function newBookingIdentity(): { id: string; token: string; tokenHash: string } {
  const id = randomUUID();
  const token = manageToken(id);
  return { id, token, tokenHash: tokenHash(token) };
}

/** Enlace del comensal: https://…/la-taberna/reserva/<token>?lang=en. */
export function manageUrl(site: string, slug: string, token: string, locale: string): string {
  return `${site}/${slug}/reserva/${token}?lang=${locale}`;
}

/** Huella con secreto para las claves del límite de intentos (el dato en claro nunca se guarda): sha256(secreto + dato). */
export function secretFingerprint(value: string): string {
  return createHash('sha256').update(`${manageTokenSecret()}${value}`).digest('hex').slice(0, 32);
}

/** Huella de la IP para el límite de intentos (la IP nunca se guarda). */
export function ipFingerprint(ip: string): string {
  return secretFingerprint(ip);
}
