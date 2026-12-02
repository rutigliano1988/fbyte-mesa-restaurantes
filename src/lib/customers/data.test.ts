import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: { total: 0, customers: [] }, error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));

const { READ_PAGE, readAll, searchCustomers } = await import('./data');

describe('lectura de clientes', () => {
  it('readAll pide páginas de 1000 hasta que una llega incompleta', async () => {
    const asked: [number, number][] = [];
    const rows = await readAll(async (from, to) => {
      asked.push([from, to]);
      return { data: Array.from({ length: from === 0 ? READ_PAGE : 3 }, (_, i) => from + i), error: null };
    });
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(rows).toHaveLength(1003);
    expect(await readAll(async () => ({ data: null, error: null }))).toEqual([]);
  });

  it('readAll lanza si una página falla', async () => {
    await expect(readAll(async () => ({ data: null, error: { message: 'boom' } }))).rejects.toThrow('boom');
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
});
