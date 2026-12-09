import { describe, expect, it, vi } from 'vitest';
import { MENU_VIEW_ENDPOINT, menuViewBody, parseMenuView, sendMenuView } from './menu-view-counter';

const MENU = '11111111-1111-4111-8111-111111111111';

describe('contador de visitas a la carta (navegador)', () => {
  it('el cuerpo solo lleva el restaurante y la carta, y se lee de vuelta', () => {
    expect(menuViewBody('la-taberna', MENU)).toBe(`{"slug":"la-taberna","menuId":"${MENU}"}`);
    expect(parseMenuView(menuViewBody('la-taberna', MENU))).toEqual({ slug: 'la-taberna', menuId: MENU });
  });

  it('cualquier otra cosa no vale: no JSON, campos de más o de menos, slug o id raros', () => {
    for (const body of [
      '',
      'hola',
      'null',
      '[]',
      JSON.stringify({ slug: 'la-taberna' }),
      JSON.stringify({ slug: 'la-taberna', menuId: MENU, email: 'ana@example.com' }),
      JSON.stringify({ slug: 'La Taberna', menuId: MENU }),
      JSON.stringify({ slug: 'la', menuId: MENU }),
      JSON.stringify({ slug: 'la-taberna', menuId: 'no-es-un-id' }),
      JSON.stringify({ slug: 'a'.repeat(61), menuId: MENU }),
    ]) {
      expect(parseMenuView(body), body).toBeNull();
    }
  });

  it('sendMenuView hace un POST sin cookies y con keepalive', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    await sendMenuView('la-taberna', MENU, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(MENU_VIEW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: menuViewBody('la-taberna', MENU),
      credentials: 'omit',
      keepalive: true,
      cache: 'no-store',
    });
  });

  it('sendMenuView no lanza nunca (sin red, la visita no se cuenta y ya está)', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(sendMenuView('la-taberna', MENU, fetchImpl)).resolves.toBeUndefined();
  });
});
