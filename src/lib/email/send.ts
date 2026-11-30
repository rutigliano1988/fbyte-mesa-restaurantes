import 'server-only';
import { render } from '@react-email/components';
import { Resend } from 'resend';
import { isRealDeploy, serverEnv } from '@/lib/env';

/**
 * error: un código corto, nunca datos personales: el `name` de Resend, RATE_LIMIT, CONCURRENT, RENDER, NETWORK o
 * EMAIL_NOT_CONFIGURED. `duplicate`: Resend rechazó la clave de idempotencia por traer otro contenido
 * (invalid_idempotent_request); se trata como «ya enviado» (ver abajo) y la cola lo anota con DUPLICATE.
 */
export type SendResult = { ok: true; id?: string; duplicate?: true } | { ok: false; error: string };

/** Errores de Resend con código propio (se reintentan como cualquier fallo, pero se distinguen en la cola). */
const OWN_CODES: Record<string, string> = { concurrent_idempotent_requests: 'CONCURRENT', rate_limit_exceeded: 'RATE_LIMIT' };

/**
 * content va en bytes: Resend solo codifica en base64 los Buffer; un string lo manda tal cual y su API lo lee como
 * base64 (adjunto roto o invalid_attachment).
 */
export type EmailAttachment = { filename: string; content: Buffer; contentType: string };

export async function sendEmail(input: {
  to: string;
  subject: string;
  react: React.ReactElement;
  replyTo?: string;
  /** Remitente; por defecto, EMAIL_FROM (invitaciones). */
  from?: string;
  attachments?: EmailAttachment[];
  /** Resend no envía dos veces la misma clave (24 h): reintentos seguros. */
  idempotencyKey?: string;
}): Promise<SendResult> {
  // Logs sin datos personales: el asunto lleva el nombre del cliente, así que nunca se registra; solo la clave de la cola.
  const ref = input.idempotencyKey;
  const env = serverEnv();
  if (!env.RESEND_API_KEY) {
    if (isRealDeploy()) {
      // En Vercel (production o preview) nunca fingimos que se ha enviado.
      console.error('[email] falta RESEND_API_KEY en el despliegue: no se envía nada', { ref });
      return { ok: false, error: 'EMAIL_NOT_CONFIGURED' };
    }
    // Modo desarrollo: sin clave no se envía nada (y no registramos ni destinatario ni asunto).
    console.info('[email:dev] sin RESEND_API_KEY: no se envía', { ref });
    return { ok: true };
  }
  // Se pinta aquí (y no dentro de Resend) para distinguir un fallo de la plantilla de uno de red.
  let html: string;
  try {
    html = await render(input.react);
  } catch {
    console.error('[email] no se pudo pintar la plantilla', { ref });
    return { ok: false, error: 'RENDER' };
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const payload = {
      from: input.from ?? env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html,
      replyTo: input.replyTo,
      attachments: input.attachments,
    };
    const { data, error } = input.idempotencyKey
      ? await resend.emails.send(payload, { idempotencyKey: input.idempotencyKey })
      : await resend.emails.send(payload);
    // invalid_idempotent_request: esta clave ya se usó con otro contenido. Nuestras claves son una por fila de la cola
    // y el contenido de una fila es determinista (el DTSTAMP del .ics sale de su created_at), así que solo pasa si un
    // envío anterior con esta clave ya salió (y algo de la reserva cambió después): cuenta como enviado, no como fallo;
    // la cola lo registra con DUPLICATE.
    if (error?.name === 'invalid_idempotent_request') return { ok: true, duplicate: true };
    if (error) {
      const code = OWN_CODES[error.name] ?? (error.name || 'SEND_FAILED');
      console.error('[email] Resend rechazó el envío', { ref, error: code });
      return { ok: false, error: code };
    }
    return { ok: true, id: data?.id };
  } catch {
    console.error('[email] fallo de red al enviar', { ref });
    return { ok: false, error: 'NETWORK' };
  }
}
