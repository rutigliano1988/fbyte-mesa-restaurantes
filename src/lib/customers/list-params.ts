import { CUSTOMER_TAG_LABELS_ES, CUSTOMER_TAGS, type CustomerTag } from '@/lib/reservations/codes';

/** Filtros y órdenes de la lista (igual que public.search_customers). */
export const CUSTOMER_FILTERS = ['marketing', 'no_shows', 'inactive', 'anonymized'] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
export const CUSTOMER_ORDERS = ['last_visit', 'name', 'visits'] as const;
export type CustomerOrder = (typeof CUSTOMER_ORDERS)[number];

export const CUSTOMERS_PER_PAGE = 50;
export const MAX_QUERY_LENGTH = 100;
const MAX_PAGE = 10_000;

export const FILTER_LABELS_ES: Record<CustomerFilter, string> = {
  marketing: 'Con consentimiento comercial',
  no_shows: 'Con no-shows',
  inactive: 'Sin visitas en 6 meses',
  anonymized: 'Anonimizados',
};

export const ORDER_LABELS_ES: Record<CustomerOrder, string> = {
  last_visit: 'Última visita',
  name: 'Nombre',
  visits: 'Visitas',
};

/** Lo que se ve en la URL, en castellano (?filtro=sin-visitas&orden=nombre&tag=habitual). */
const FILTER_SLUGS: Record<CustomerFilter, string> = {
  marketing: 'consentimiento',
  no_shows: 'no-shows',
  inactive: 'sin-visitas',
  anonymized: 'anonimizados',
};
const ORDER_SLUGS: Record<CustomerOrder, string> = { last_visit: 'ultima-visita', name: 'nombre', visits: 'visitas' };
const TAG_SLUGS: Record<CustomerTag, string> = { vip: 'vip', regular: 'habitual', problem: 'problematico' };

export type CustomerListParams = {
  q: string;
  tag: CustomerTag | null;
  filter: CustomerFilter | null;
  order: CustomerOrder;
  page: number;
};

export const DEFAULT_LIST_PARAMS: CustomerListParams = { q: '', tag: null, filter: null, order: 'last_visit', page: 1 };

type SearchParams = Record<string, string | string[] | undefined>;

/** Un valor de la URL; si llega repetido (?q=a&q=b) o no llega, ninguno. */
function single(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function fromSlug<K extends string>(slugs: Record<K, string>, value: string | undefined): K | null {
  if (value === undefined) return null;
  const found = (Object.keys(slugs) as K[]).find((k) => slugs[k] === value.trim().toLowerCase());
  return found ?? null;
}

/** Lo escrito en el buscador: sin caracteres de control, espacios juntados y como mucho 100 caracteres. */
export function cleanQuery(value: string | undefined): string {
  if (!value) return '';
  const text = value.replace(/[\p{Cc}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...text].slice(0, MAX_QUERY_LENGTH).join('').trim();
}

/** ?q=&tag=&filtro=&orden=&pagina= → parámetros de la búsqueda (lo que no se entiende, el valor por defecto). */
export function parseCustomerListParams(sp: SearchParams): CustomerListParams {
  const page = single(sp.pagina);
  const pageNumber = page !== undefined && /^\d{1,5}$/.test(page) ? Number(page) : 1;
  return {
    q: cleanQuery(single(sp.q)),
    tag: fromSlug(TAG_SLUGS, single(sp.tag)),
    filter: fromSlug(FILTER_SLUGS, single(sp.filtro)),
    order: fromSlug(ORDER_SLUGS, single(sp.orden)) ?? DEFAULT_LIST_PARAMS.order,
    page: pageNumber >= 1 && pageNumber <= MAX_PAGE ? pageNumber : 1,
  };
}

/** URL de la lista con esos parámetros; los que valen lo de por defecto no salen. */
export function customerListHref(base: string, params: Partial<CustomerListParams>): string {
  const p = { ...DEFAULT_LIST_PARAMS, ...params };
  const query = new URLSearchParams();
  if (p.q) query.set('q', p.q);
  if (p.tag) query.set('tag', TAG_SLUGS[p.tag]);
  if (p.filter) query.set('filtro', FILTER_SLUGS[p.filter]);
  if (p.order !== DEFAULT_LIST_PARAMS.order) query.set('orden', ORDER_SLUGS[p.order]);
  if (p.page > 1) query.set('pagina', String(p.page));
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}

/** Valores del formulario de búsqueda (los que lleva la URL). */
export function formValues(p: CustomerListParams): { q: string; tag: string; filtro: string; orden: string } {
  return {
    q: p.q,
    tag: p.tag ? TAG_SLUGS[p.tag] : '',
    filtro: p.filter ? FILTER_SLUGS[p.filter] : '',
    orden: ORDER_SLUGS[p.order],
  };
}

export const TAG_OPTIONS = [
  { value: '', label: 'Todas' },
  ...CUSTOMER_TAGS.map((t) => ({ value: TAG_SLUGS[t], label: CUSTOMER_TAG_LABELS_ES[t] })),
];
export const FILTER_OPTIONS = [
  { value: '', label: 'Todos' },
  ...CUSTOMER_FILTERS.map((f) => ({ value: FILTER_SLUGS[f], label: FILTER_LABELS_ES[f] })),
];
export const ORDER_OPTIONS = CUSTOMER_ORDERS.map((o) => ({ value: ORDER_SLUGS[o], label: ORDER_LABELS_ES[o] }));

/** Páginas de la lista (al menos una, aunque no haya clientes). */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / CUSTOMERS_PER_PAGE));
}

/** Hay búsqueda, etiqueta o filtro (para decir «No hay clientes con esa búsqueda» en vez de «Aún no tienes clientes»). */
export function isFiltered(p: CustomerListParams): boolean {
  return p.q !== '' || p.tag !== null || p.filter !== null;
}
