import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const MENU = '11111111-1111-4111-8111-111111111111';
const IP = '203.0.113.7';

const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => ({ rpc })) }));
const withinMenuViewLimit = vi.fn(async () => true);
vi.mock('@/lib/booking/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/booking/rate-limit')>()),
  withinMenuViewLimit,
}));

const { POST } = await import('./route');

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request('https://mesa.test/api/menu-view', { method: 'POST', body, headers: { 'x-forwarded-for': IP, ...headers } }));

beforeEach(() => {
  rpc.mockClear();
  withinMenuViewLimit.mockClear();
});

describe('POST /api/menu-view', () => {
  it('dentro del límite, cuenta la visita con record_menu_view y responde 204 sin caché', async () => {
    const res = await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }));
    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe('');
    expect(withinMenuViewLimit).toHaveBeenCalledWith(expect.anything(), 'la-taberna', MENU, IP);
    expect(rpc).toHaveBeenCalledWith('record_menu_view', { p_slug: 'la-taberna', p_menu_id: MENU });
  });

  it('pasado el límite (30 por carta y huella cada hora), no cuenta, pero responde igual: 204', async () => {
    withinMenuViewLimit.mockResolvedValueOnce(false);
    const res = await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }));
    expect(res.status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('un cuerpo que no vale (o demasiado grande) no toca la BD y responde 204', async () => {
    for (const body of ['', 'hola', JSON.stringify({ slug: 'la-taberna', menuId: 'x' }), JSON.stringify({ slug: 'la-taberna', menuId: MENU, pad: 'x'.repeat(600) })]) {
      expect((await post(body)).status, body.slice(0, 40)).toBe(204);
    }
    expect((await post('{}', { 'content-length': '100000' })).status).toBe(204);
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('si la BD falla, 204 y un log sin la IP ni su huella', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { code: '57P01', message: `caída con ${IP}` } });
    expect((await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }))).status).toBe(204);
    withinMenuViewLimit.mockRejectedValueOnce(new Error('MANAGE_TOKEN_SECRET no está definida'));
    expect((await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }))).status).toBe(204);
    expect(log).toHaveBeenCalledWith('[carta.visitas] no se pudo contar', '57P01');
    expect(JSON.stringify(log.mock.calls)).not.toContain(IP);
    log.mockRestore();
  });
});
