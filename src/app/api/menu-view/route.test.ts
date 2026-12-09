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
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('un Content-Length inflado se descarta sin leer el cuerpo, aunque el cuerpo sea válido', async () => {
    const body = JSON.stringify({ slug: 'la-taberna', menuId: MENU });
    expect(body.length).toBeLessThan(512);
    expect((await post(body, { 'content-length': '100000' })).status).toBe(204);
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('Content-Length no numérico: lee con tope: corta en cuanto pasa de 512 bytes, sin leer el resto', async () => {
    let pulls = 0;
    const chunk = new TextEncoder().encode('x'.repeat(200));
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls <= 1000) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const req = new Request('https://mesa.test/api/menu-view', {
      method: 'POST',
      body: stream,
      headers: { 'x-forwarded-for': IP, 'content-length': 'mucho' },
      // @ts-expect-error `duplex` lo exige Node para cuerpos en streaming y aún no está en los tipos de RequestInit.
      duplex: 'half',
    });
    expect((await POST(req)).status).toBe(204);
    expect(pulls).toBeLessThan(10);
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('sin la cabecera Content-Length, un flujo grande se corta sin leerlo entero', async () => {
    let pulls = 0;
    const chunk = new TextEncoder().encode('x'.repeat(200));
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls <= 1000) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const req = new Request('https://mesa.test/api/menu-view', {
      method: 'POST',
      body: stream,
      headers: { 'x-forwarded-for': IP },
      // @ts-expect-error `duplex` lo exige Node para cuerpos en streaming y aún no está en los tipos de RequestInit.
      duplex: 'half',
    });
    expect(req.headers.get('content-length')).toBeNull();
    expect((await POST(req)).status).toBe(204);
    expect(pulls).toBeLessThan(10);
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('sin Content-Length, un cuerpo pequeño y válido sí cuenta', async () => {
    const body = JSON.stringify({ slug: 'la-taberna', menuId: MENU });
    const req = new Request('https://mesa.test/api/menu-view', {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(body));
          controller.close();
        },
      }),
      headers: { 'x-forwarded-for': IP },
      // @ts-expect-error `duplex` lo exige Node para cuerpos en streaming y aún no está en los tipos de RequestInit.
      duplex: 'half',
    });
    expect((await POST(req)).status).toBe(204);
    expect(rpc).toHaveBeenCalledWith('record_menu_view', { p_slug: 'la-taberna', p_menu_id: MENU });
  });

  it('una petición de otra web (Sec-Fetch-Site distinto de same-origin) no cuenta; sin la cabecera, sí', async () => {
    const body = JSON.stringify({ slug: 'la-taberna', menuId: MENU });
    for (const site of ['cross-site', 'same-site', 'none']) {
      expect((await post(body, { 'sec-fetch-site': site })).status, site).toBe(204);
    }
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect((await post(body, { 'sec-fetch-site': 'same-origin' })).status).toBe(204);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect((await post(body)).status).toBe(204);
    expect(rpc).toHaveBeenCalledTimes(2);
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
