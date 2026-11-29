/** ¿La hora (HH:MM) es la una de la madrugada o de la tarde («01:..»)? Pide el artículo en singular. */
export function isOneOClock(time: string): boolean {
  return /^0?1:/.test(time);
}
