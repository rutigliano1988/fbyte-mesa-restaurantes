import { BRAND } from '@/config/brand';

/**
 * Nombre visible del remitente: «La Taberna vía Mesa». Sin comillas, barras invertidas, ángulos ni caracteres de
 * control (no pueden romper la cabecera From), espacios juntados y como mucho 60 caracteres del restaurante.
 */
export function senderName(restaurantName: string, product: string = BRAND.productName): string {
  const clean = restaurantName
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/["\\<>«»“”„]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return clean ? `${clean} vía ${product}` : product;
}

/** Cabecera From: "La Taberna vía Mesa" <reservas@fbytesolutions.com>. */
export function fromHeader(name: string, address: string): string {
  return `"${name}" <${address}>`;
}
