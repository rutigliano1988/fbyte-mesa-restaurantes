import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_BUCKET } from '@/lib/media';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DemoResetDeps } from './reset';

/** Las fotos viven en el repositorio; next.config.ts las mete en la función de /admin (outputFileTracingIncludes). */
const ASSETS_DIR = path.join(process.cwd(), 'src/lib/demo/assets');

/** Supabase con la clave secreta (se salta RLS): solo para el reinicio, que ya ha comprobado que es FByte. */
export function demoResetDeps(): DemoResetDeps {
  const admin = createAdminClient();
  const bucket = admin.storage.from(MEDIA_BUCKET);
  return {
    async currentDemoId() {
      const { data, error } = await admin.from('restaurants').select('id').eq('is_demo', true).maybeSingle();
      if (error) throw new Error(error.code || 'SELECT');
      return (data?.id as string | undefined) ?? null;
    },
    readAsset: (file) => readFile(path.join(ASSETS_DIR, file)),
    async upload(objectPath, body) {
      const { error } = await bucket.upload(objectPath, body, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
      if (error) throw new Error('UPLOAD');
    },
    async remove(paths) {
      const { error } = await bucket.remove(paths);
      if (error) throw new Error('REMOVE');
    },
    async listFolder(restaurantId) {
      const out: string[] = [];
      for (const dir of [restaurantId, `${restaurantId}/gallery`, `${restaurantId}/dishes`]) {
        const { data, error } = await bucket.list(dir, { limit: 1000 });
        if (error) throw new Error('LIST');
        // Las carpetas salen con id null: solo se borran archivos.
        for (const o of data ?? []) if (o.id) out.push(`${dir}/${o.name}`);
      }
      return out;
    },
    async resetRpc(data, adminId) {
      const { data: id, error } = await admin.rpc('reset_demo_restaurant', { p_data: data, p_admin: adminId });
      if (error) return { ok: false, code: error.message.includes('DEMO_SLUG_TAKEN') ? 'DEMO_SLUG_TAKEN' : error.code || 'RPC' };
      return { ok: true, id: id as string };
    },
  };
}
