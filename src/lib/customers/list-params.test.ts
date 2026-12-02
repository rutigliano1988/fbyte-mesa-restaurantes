import { describe, expect, it } from 'vitest';
import {
  cleanQuery,
  customerListHref,
  DEFAULT_LIST_PARAMS,
  FILTER_OPTIONS,
  formValues,
  isFiltered,
  ORDER_OPTIONS,
  pageCount,
  parseCustomerListParams,
  TAG_OPTIONS,
} from './list-params';

const BASE = '/panel/r/clientes';

describe('parámetros de la lista de clientes en la URL', () => {
  it('sin nada: última visita, página 1, sin búsqueda ni filtros', () => {
    expect(parseCustomerListParams({})).toEqual(DEFAULT_LIST_PARAMS);
    expect(DEFAULT_LIST_PARAMS).toEqual({ q: '', tag: null, filter: null, order: 'last_visit', page: 1 });
  });

  it('lee búsqueda, etiqueta, filtro, orden y página en castellano', () => {
    expect(parseCustomerListParams({ q: ' Ana  García ', tag: 'habitual', filtro: 'sin-visitas', orden: 'nombre', pagina: '3' })).toEqual({
      q: 'Ana García',
      tag: 'regular',
      filter: 'inactive',
      order: 'name',
      page: 3,
    });
    expect(parseCustomerListParams({ tag: 'problematico', filtro: 'no-shows', orden: 'visitas' })).toMatchObject({
      tag: 'problem',
      filter: 'no_shows',
      order: 'visits',
    });
    expect(parseCustomerListParams({ tag: 'VIP', filtro: 'Consentimiento' })).toMatchObject({ tag: 'vip', filter: 'marketing' });
    expect(parseCustomerListParams({ filtro: 'anonimizados' }).filter).toBe('anonymized');
  });

  it('lo que no entiende vale lo de por defecto (también si llega repetido)', () => {
    expect(parseCustomerListParams({ tag: 'oro', filtro: 'todos', orden: 'azar', pagina: '0' })).toEqual(DEFAULT_LIST_PARAMS);
    for (const pagina of ['-1', '1.5', 'dos', '10001', '999999', '']) expect(parseCustomerListParams({ pagina }).page, pagina).toBe(1);
    expect(parseCustomerListParams({ pagina: '10000' }).page).toBe(10000);
    expect(parseCustomerListParams({ q: ['ana', 'luis'], orden: ['nombre', 'visitas'] })).toEqual(DEFAULT_LIST_PARAMS);
  });

  it('la búsqueda: sin caracteres de control y como mucho 100 caracteres (sin partir un emoji)', () => {
    expect(cleanQuery('Ana\u0000\u0007 \n García\t')).toBe('Ana García');
    expect(cleanQuery('x'.repeat(150))).toHaveLength(100);
    expect([...cleanQuery('😀'.repeat(120))]).toHaveLength(100);
    expect(cleanQuery(undefined)).toBe('');
  });

  it('construye la URL con lo que no es por defecto, en castellano', () => {
    expect(customerListHref(BASE, {})).toBe(BASE);
    expect(customerListHref(BASE, { q: 'José Núñez', tag: 'regular', filter: 'marketing', order: 'visits', page: 2 })).toBe(
      `${BASE}?q=Jos%C3%A9+N%C3%BA%C3%B1ez&tag=habitual&filtro=consentimiento&orden=visitas&pagina=2`,
    );
    expect(customerListHref(BASE, { order: 'last_visit', page: 1 })).toBe(BASE);
    // Ida y vuelta: lo que se escribe en la URL se lee igual.
    const params = { q: 'ana', tag: 'problem', filter: 'inactive', order: 'name', page: 4 } as const;
    const sp = Object.fromEntries(new URL(customerListHref(BASE, params), 'https://x.test').searchParams);
    expect(parseCustomerListParams(sp)).toEqual(params);
  });

  it('valores del formulario y opciones de los desplegables', () => {
    expect(formValues(DEFAULT_LIST_PARAMS)).toEqual({ q: '', tag: '', filtro: '', orden: 'ultima-visita' });
    expect(formValues({ q: 'a', tag: 'vip', filter: 'anonymized', order: 'name', page: 1 })).toEqual({
      q: 'a',
      tag: 'vip',
      filtro: 'anonimizados',
      orden: 'nombre',
    });
    expect(TAG_OPTIONS.map((o) => o.label)).toEqual(['Todas', 'VIP', 'Habitual', 'Problemático']);
    expect(FILTER_OPTIONS.map((o) => o.label)).toEqual([
      'Todos',
      'Con consentimiento comercial',
      'Con no-shows',
      'Sin visitas en 6 meses',
      'Anonimizados',
    ]);
    expect(ORDER_OPTIONS.map((o) => o.label)).toEqual(['Última visita', 'Nombre', 'Visitas']);
  });

  it('páginas y si hay algún filtro', () => {
    expect([0, 1, 50, 51, 100, 101].map(pageCount)).toEqual([1, 1, 1, 2, 2, 3]);
    expect(isFiltered(DEFAULT_LIST_PARAMS)).toBe(false);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, order: 'name', page: 3 })).toBe(false);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, q: 'a' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, filter: 'anonymized' })).toBe(true);
  });
});
