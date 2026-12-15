import { BRAND } from '@/config/brand';
import { fullAddress } from '@/lib/public/format';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

type Restaurant = Pick<
  PublicRestaurant,
  'name' | 'legalName' | 'taxId' | 'addressLine' | 'postalCode' | 'city' | 'contactEmail' | 'phone' | 'isDemo'
>;

/**
 * Quién firma las páginas legales de la web de un restaurante. `taxLabel` null = el CIF/NIF español de siempre.
 * En la demo los datos del restaurante son inventados y quien trata los datos de verdad es FByte: firma FByte.
 */
export type LegalHolder = {
  name: string;
  taxLabel: string | null;
  taxId: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  isFbyte: boolean;
};

export function legalHolder(r: Restaurant): LegalHolder {
  if (r.isDemo) {
    const L = BRAND.legal;
    return { name: L.name, taxLabel: L.taxIdLabel, taxId: L.taxId, address: L.address, email: L.email, phone: L.phone, isFbyte: true };
  }
  return {
    name: r.legalName ?? r.name,
    taxLabel: null,
    taxId: r.taxId,
    address: fullAddress(r),
    email: r.contactEmail,
    phone: r.phone,
    isFbyte: false,
  };
}
