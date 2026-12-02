import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: { total: 0, customers: [] }, error: null }),
);
type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number | null };
/** Consulta encadenable de supabase-js: cada método devuelve la misma y, al esperarla, da el resultado en cola. */
const results: Result[] = [];
const from = vi.fn((table: string) => {
  void table;
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order', 'range']) query[m] = vi.fn(() => query);
  query.then = (resolve: (r: Result) => unknown) => resolve(results.shift() ?? { data: [], error: null });
  return query;
});
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc, from })) }));

const { READ_PAGE, getAuditPage, readAll, searchCustomers } = await import('./data');

describe('lectura de clientes', () => {
  it('readAll pide páginas de 1000 hasta que una llega incompleta', async () => {
    const asked: [number, number][] = [];
    const rows = await readAll(async (from, to) => {
      asked.push([from, to]);
      return { data: Array.from({ length: from === 0 ? READ_PAGE : 3 }, (_, i) => from + i), error: null };
    }, 'customers');
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(rows).toHaveLength(1003);
    expect(await readAll(async () => ({ data: null, error: null }), 'customers')).toEqual([]);
  });

  it('readAll lanza si una página falla, con la tabla por delante', async () => {
    await expect(readAll(async () => ({ data: null, error: { message: 'boom' } }), 'customers')).rejects.toThrow('customers: boom');
  });

  it('searchCustomers manda los parámetros a search_customers y lee la respuesta', async () => {
    const list = await searchCustomers('r1', { q: 'ana', tag: 'vip', filter: null, order: 'name', page: 2 });
    expect(rpc).toHaveBeenCalledWith('search_customers', {
      p_restaurant_id: 'r1',
      p_query: 'ana',
      p_tag: 'vip',
      p_filter: null,
      p_order: 'name',
      p_page: 2,
    });
    expect(list).toEqual({ total: 0, customers: [] });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(searchCustomers('r1', { q: '', tag: null, filter: null, order: 'last_visit', page: 1 })).rejects.toThrow('search_customers: FORBIDDEN');
  });

  describe('getAuditPage', () => {
    const ok = { data: [], error: null, count: 7 };
    const team = { data: [], error: null };

    it('con la página fuera de rango (PGRST103) devuelve sin entradas y con el total real', async () => {
      rpc.mockResolvedValueOnce(team);
      results.push({ data: null, error: { message: 'Requested range not satisfiable', code: 'PGRST103' } }, { data: null, error: null, count: 120 });
      expect(await getAuditPage('r1', 99)).toEqual({ total: 120, entries: [], team: [] });
      expect(from).toHaveBeenLastCalledWith('customer_audit_log');
    });

    it('cualquier otro error del registro sigue lanzando', async () => {
      rpc.mockResolvedValueOnce(team);
      results.push({ data: null, error: { message: 'boom', code: '42501' } });
      await expect(getAuditPage('r1', 1)).rejects.toThrow('customer_audit_log: boom');
      rpc.mockResolvedValueOnce(team);
      results.push({ data: null, error: { message: 'sin código' } });
      await expect(getAuditPage('r1', 1)).rejects.toThrow('customer_audit_log: sin código');
    });

    it('si falla el recuento de una página fuera de rango, lanza', async () => {
      rpc.mockResolvedValueOnce(team);
      results.push({ data: null, error: { message: 'x', code: 'PGRST103' } }, { data: null, error: { message: 'conteo roto' } });
      await expect(getAuditPage('r1', 99)).rejects.toThrow('customer_audit_log: conteo roto');
    });

    it('una página dentro de rango usa el total de la propia consulta', async () => {
      rpc.mockResolvedValueOnce(team);
      results.push(ok);
      expect(await getAuditPage('r1', 1)).toEqual({ total: 7, entries: [], team: [] });
    });
  });
});
