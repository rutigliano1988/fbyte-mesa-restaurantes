import { type DemoData, generateDemo } from './generate';

/** Lo que el reinicio necesita de fuera (Supabase y el disco). Las que fallan, lanzan. */
export type DemoResetDeps = {
  currentDemoId(): Promise<string | null>;
  readAsset(file: string): Promise<Buffer>;
  upload(path: string, body: Buffer): Promise<void>;
  remove(paths: string[]): Promise<void>;
  /** Todas las fotos guardadas del restaurante: <id>/, <id>/gallery/ y <id>/dishes/. */
  listFolder(restaurantId: string): Promise<string[]>;
  resetRpc(data: DemoData, adminId: string): Promise<{ ok: true; id: string } | { ok: false; code: string }>;
};

export type DemoResetResult = { ok: true; restaurantId: string } | { ok: false; code: 'DEMO_SLUG_TAKEN' | 'UPLOAD_FAILED' | 'FAILED' };

export const DEMO_RESET_MESSAGES = {
  ok: 'Demo reiniciada con datos nuevos de hoy.',
  slugTaken: 'La dirección /demo la tiene otro restaurante. Cámbiale la dirección y vuelve a intentarlo.',
  failed: 'Algo ha fallado. Vuelve a intentarlo en un momento.',
  warning: 'Se borra la demo entera, también las reservas que haya hecho la gente, y se vuelve a crear con datos de hoy.',
} as const;

async function quietRemove(deps: DemoResetDeps, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await deps.remove(paths);
  } catch {
    console.error('[admin.demo] limpieza', 'REMOVE_FAILED');
  }
}

/**
 * Reinicia la demo: sube las fotos bajo el id nuevo, llama a reset_demo_restaurant (todo o nada) y, si sale
 * bien, borra la carpeta de la demo anterior. Si algo falla antes de la BD, no queda nada subido.
 */
export async function resetDemo(
  input: { today: string; restaurantId: string; adminId: string },
  deps: DemoResetDeps,
): Promise<DemoResetResult> {
  const previous = await deps.currentDemoId();
  const { data, photos } = generateDemo({ today: input.today, restaurantId: input.restaurantId });

  const uploaded: string[] = [];
  try {
    for (const p of photos) {
      await deps.upload(p.path, await deps.readAsset(p.file));
      uploaded.push(p.path);
    }
  } catch {
    console.error('[admin.demo]', 'UPLOAD_FAILED');
    await quietRemove(deps, uploaded);
    return { ok: false, code: 'UPLOAD_FAILED' };
  }

  const result = await deps.resetRpc(data, input.adminId);
  if (!result.ok) {
    console.error('[admin.demo]', result.code);
    await quietRemove(deps, uploaded);
    return { ok: false, code: result.code === 'DEMO_SLUG_TAKEN' ? 'DEMO_SLUG_TAKEN' : 'FAILED' };
  }

  if (previous && previous !== input.restaurantId) {
    try {
      await quietRemove(deps, await deps.listFolder(previous));
    } catch {
      console.error('[admin.demo] limpieza', 'CLEANUP_FAILED');
    }
  }
  return { ok: true, restaurantId: result.id };
}
