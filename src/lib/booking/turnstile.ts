import 'server-only';
import { isIP } from 'node:net';

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type TurnstileResult = 'ok' | 'failed' | 'not_configured';

/**
 * Comprueba en el servidor el token del widget de Turnstile (siteverify) antes de tocar la BD. Sin secreto (producción
 * sin claves) nunca se deja pasar. Un fallo de red o una respuesta rara cuentan como fallido. Logs sin la IP ni el token.
 */
export async function verifyTurnstile(
  token: string,
  ip: string | null,
  opts: { secret: string | null; fetchImpl?: typeof fetch },
): Promise<TurnstileResult> {
  if (!opts.secret) return 'not_configured';
  if (!token || token.length > 2048) return 'failed';
  const body = new URLSearchParams({ secret: opts.secret, response: token });
  if (ip && isIP(ip) !== 0) body.set('remoteip', ip);
  try {
    const res = await (opts.fetchImpl ?? fetch)(SITEVERIFY, { method: 'POST', body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      console.error('[turnstile] siteverify respondió', res.status);
      return 'failed';
    }
    const data = (await res.json()) as { success?: unknown };
    return data.success === true ? 'ok' : 'failed';
  } catch (e) {
    console.error('[turnstile] no se pudo comprobar', e instanceof Error ? e.name : 'error');
    return 'failed';
  }
}
