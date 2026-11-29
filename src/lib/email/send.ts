import 'server-only';
import { Resend } from 'resend';
import { isProductionDeploy, serverEnv } from '@/lib/env';

/** error: un código corto (nombre del error de Resend o NETWORK), nunca datos personales. */
export type SendResult = { ok: true; id?: string } | { ok: false; error: string };

export type EmailAttachment = { filename: string; content: string; contentType: string };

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
    if (isProductionDeploy()) {
      // En producción nunca fingimos que se ha enviado.
      console.error('[email] falta RESEND_API_KEY en producción: no se envía nada', { ref });
      return { ok: false, error: 'EMAIL_NOT_CONFIGURED' };
    }
    // Modo desarrollo: sin clave no se envía nada (y no registramos ni destinatario ni asunto).
    console.info('[email:dev] sin RESEND_API_KEY: no se envía', { ref });
    return { ok: true };
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const payload = {
      from: input.from ?? env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      react: input.react,
      replyTo: input.replyTo,
      attachments: input.attachments,
    };
    const { data, error } = input.idempotencyKey
      ? await resend.emails.send(payload, { idempotencyKey: input.idempotencyKey })
      : await resend.emails.send(payload);
    if (error) {
      console.error('[email] Resend rechazó el envío', { ref, error: error.name });
      return { ok: false, error: error.name || 'SEND_FAILED' };
    }
    return { ok: true, id: data?.id };
  } catch {
    console.error('[email] fallo de red al enviar', { ref });
    return { ok: false, error: 'NETWORK' };
  }
}
