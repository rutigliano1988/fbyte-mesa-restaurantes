import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoAssetFiles } from './generate';
import { type DemoResetDeps, resetDemo } from './reset';

const OLD = '0b5d7e1a-2c3f-4a6b-8d9e-0f1a2b3c4d5e';
const NEW = '3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c';
const ADMIN = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const input = { today: '2026-11-10', restaurantId: NEW, adminId: ADMIN };

function fakeDeps(over: Partial<DemoResetDeps> = {}) {
  const uploaded: string[] = [];
  const removed: string[][] = [];
  const deps: DemoResetDeps = {
    currentDemoId: vi.fn(async () => OLD),
    readAsset: vi.fn(async (file: string) => Buffer.from(file)),
    upload: vi.fn(async (path: string) => {
      uploaded.push(path);
    }),
    remove: vi.fn(async (paths: string[]) => {
      removed.push(paths);
    }),
    listFolder: vi.fn(async (id: string) => [`${id}/logo-casa-candela.webp`, `${id}/gallery/sala-1.webp`, `${id}/dishes/x.webp`]),
    resetRpc: vi.fn(async () => ({ ok: true as const, id: NEW })),
    ...over,
  };
  return { deps, uploaded, removed };
}

afterEach(() => vi.restoreAllMocks());

describe('reinicio de la demo', () => {
  it('sube las 17 fotos bajo el id nuevo, llama a la función y borra la carpeta de la demo anterior', async () => {
    const { deps, uploaded, removed } = fakeDeps();
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(uploaded).toHaveLength(demoAssetFiles().length);
    expect(uploaded.every((p) => p.startsWith(`${NEW}/`))).toBe(true);
    expect(deps.resetRpc).toHaveBeenCalledWith(expect.objectContaining({ restaurant: expect.objectContaining({ id: NEW, slug: 'demo' }) }), ADMIN);
    expect(deps.listFolder).toHaveBeenCalledWith(OLD);
    expect(removed).toEqual([[`${OLD}/logo-casa-candela.webp`, `${OLD}/gallery/sala-1.webp`, `${OLD}/dishes/x.webp`]]);
  });

  it('la primera vez (sin demo anterior) no borra nada', async () => {
    const { deps, removed } = fakeDeps({ currentDemoId: vi.fn(async () => null) });
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(deps.listFolder).not.toHaveBeenCalled();
    expect(removed).toEqual([]);
  });

  it('si falla una subida, borra lo subido y no toca la BD', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const { deps, removed } = fakeDeps({
      upload: vi.fn(async () => {
        n += 1;
        if (n === 3) throw new Error('storage caído');
      }),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'UPLOAD_FAILED' });
    expect(deps.resetRpc).not.toHaveBeenCalled();
    expect(removed).toHaveLength(1);
    expect(removed[0]).toHaveLength(2);
    expect(log).toHaveBeenCalledWith('[admin.demo]', 'UPLOAD_FAILED');
  });

  it('si la función dice DEMO_SLUG_TAKEN, borra las fotos nuevas y lo devuelve; la carpeta anterior no se toca', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, removed } = fakeDeps({ resetRpc: vi.fn(async () => ({ ok: false as const, code: 'DEMO_SLUG_TAKEN' })) });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'DEMO_SLUG_TAKEN' });
    expect(removed).toHaveLength(1);
    expect(removed[0].every((p) => p.startsWith(`${NEW}/`))).toBe(true);
    expect(deps.listFolder).not.toHaveBeenCalled();
  });

  it('cualquier otro fallo de la función → FAILED (el log solo lleva el código)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = fakeDeps({ resetRpc: vi.fn(async () => ({ ok: false as const, code: '23P01' })) });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'FAILED' });
    expect(log).toHaveBeenCalledWith('[admin.demo]', '23P01');
  });

  it('si la función lanza una excepción, borra las fotos nuevas y devuelve FAILED sin que se escape', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, removed } = fakeDeps({
      resetRpc: vi.fn(async () => {
        throw new Error('red caída');
      }),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'FAILED' });
    expect(removed).toHaveLength(1);
    expect(removed[0].every((p) => p.startsWith(`${NEW}/`))).toBe(true);
    expect(deps.listFolder).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('[admin.demo]', 'RPC_THROWN');
  });

  it('si la función falla pero la BD ya tiene la demo nueva (se confirmó y se perdió la respuesta), conserva las fotos y limpia la anterior', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ids = [OLD, NEW];
    const { deps, removed } = fakeDeps({
      currentDemoId: vi.fn(async () => ids.shift() ?? NEW),
      resetRpc: vi.fn(async () => ({ ok: false as const, code: 'FETCH_ERROR' })),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(deps.listFolder).toHaveBeenCalledWith(OLD);
    expect(removed).toHaveLength(1);
    expect(removed[0].every((p) => p.startsWith(`${OLD}/`))).toBe(true);
    expect(log).toHaveBeenCalledWith('[admin.demo]', 'FETCH_ERROR');
  });

  it('si la función falla y no se puede consultar la demo actual, borra las fotos nuevas y devuelve FAILED', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const { deps, removed } = fakeDeps({
      currentDemoId: vi.fn(async () => {
        n += 1;
        if (n > 1) throw new Error('BD caída');
        return OLD;
      }),
      resetRpc: vi.fn(async () => ({ ok: false as const, code: '08006' })),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'FAILED' });
    expect(removed).toHaveLength(1);
    expect(removed[0].every((p) => p.startsWith(`${NEW}/`))).toBe(true);
    expect(deps.listFolder).not.toHaveBeenCalled();
  });

  it('si falla la limpieza de la demo anterior, la demo nueva vale igual (solo se registra)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = fakeDeps({
      listFolder: vi.fn(async () => {
        throw new Error('list caído');
      }),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(log).toHaveBeenCalledWith('[admin.demo] limpieza', 'CLEANUP_FAILED');
  });
});
