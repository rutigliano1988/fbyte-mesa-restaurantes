import { drainOutbox } from '@/lib/email/deliver';
import { bearerMatches } from '@/lib/email/cron-auth';
import { cronSecret } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * La llama pg_cron cada hora (con pg_net y la clave de Vault): vacía la cola de emails. Recordatorios, cierre
 * automático y limpieza ya los ha hecho la BD en public.run_hourly_jobs().
 */
export async function POST(request: Request) {
  const secret = cronSecret();
  if (!secret) {
    console.error('[cron] falta CRON_SECRET: no se vacía la cola');
    return Response.json({ error: 'CRON_NOT_CONFIGURED' }, { status: 503 });
  }
  if (!bearerMatches(request.headers.get('authorization'), secret)) {
    return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
  const stats = await drainOutbox();
  console.info('[cron] cola de emails', stats);
  return Response.json(stats);
}
