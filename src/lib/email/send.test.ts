import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const sendMock = vi.fn();
const renderMock = vi.fn(async () => '<p>hola</p>');
vi.mock('@react-email/components', () => ({ render: (...args: unknown[]) => (renderMock as (...a: unknown[]) => Promise<string>)(...args) }));
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

const base = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
  SUPABASE_SECRET_KEY: 'sb_secret_x',
  NEXT_PUBLIC_SITE_URL: 'https://mesa.example.com',
};
const input = { to: 'pepe@example.com', subject: 'Hola', react: null as unknown as React.ReactElement };

beforeEach(() => {
  for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
  vi.stubEnv('RESEND_API_KEY', '');
  vi.stubEnv('VERCEL_ENV', undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  sendMock.mockReset();
  renderMock.mockReset();
  renderMock.mockResolvedValue('<p>hola</p>');
});

it('en desarrollo sin clave no envía y el log no incluye el destinatario', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const { sendEmail } = await import('./send');
  expect(await sendEmail(input)).toEqual({ ok: true });
  expect(sendMock).not.toHaveBeenCalled();
  const logged = JSON.stringify(info.mock.calls);
  expect(logged).not.toContain('Hola');
  expect(logged).not.toContain('pepe@example.com');
});

it('en producción sin clave falla con EMAIL_NOT_CONFIGURED y registra un error sin destinatario', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { sendEmail } = await import('./send');
  expect(await sendEmail(input)).toEqual({ ok: false, error: 'EMAIL_NOT_CONFIGURED' });
  expect(sendMock).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalled();
  expect(JSON.stringify(error.mock.calls)).not.toContain('pepe@example.com');
  expect(JSON.stringify(error.mock.calls)).not.toContain('Hola');
});

it('en una preview de Vercel sin clave también falla con EMAIL_NOT_CONFIGURED (no finge el envío)', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL_ENV', 'preview');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { sendEmail } = await import('./send');
  expect(await sendEmail(input)).toEqual({ ok: false, error: 'EMAIL_NOT_CONFIGURED' });
  expect(sendMock).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalled();
});

it('con clave envía con Resend', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_123');
  sendMock.mockResolvedValue({ data: { id: 'em_1' }, error: null });
  const { sendEmail } = await import('./send');
  expect(await sendEmail(input)).toEqual({ ok: true, id: 'em_1' });
  expect(sendMock).toHaveBeenCalledWith(expect.objectContaining({ to: 'pepe@example.com', subject: 'Hola' }));
});

it('remitente, adjuntos y clave de idempotencia; un rechazo devuelve el código, no el mensaje ni el asunto', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_123');
  sendMock.mockResolvedValueOnce({ data: { id: 'em_2' }, error: null });
  const { sendEmail } = await import('./send');
  const attachments = [{ filename: 'reserva.ics', content: Buffer.from('BEGIN:VCALENDAR\r\n', 'utf8'), contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }];
  await sendEmail({ ...input, from: '"La Taberna vía Mesa" <reservas@fbytesolutions.com>', attachments, idempotencyKey: 'outbox/1' });
  expect(sendMock).toHaveBeenCalledWith(
    expect.objectContaining({ from: '"La Taberna vía Mesa" <reservas@fbytesolutions.com>', attachments }),
    { idempotencyKey: 'outbox/1' },
  );
  // Resend manda un string tal cual y su API lo lee como base64: al SDK le llega un Buffer (que él codifica).
  const sentContent: unknown = sendMock.mock.calls[0][0].attachments[0].content;
  expect(typeof sentContent).not.toBe('string');
  expect(Buffer.isBuffer(sentContent)).toBe(true);
  expect(Buffer.from((sentContent as Buffer).toString('base64'), 'base64').toString('utf8').startsWith('BEGIN:VCALENDAR')).toBe(true);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  sendMock.mockResolvedValueOnce({ data: null, error: { name: 'validation_error', message: 'Invalid `to` field: pepe@example.com' } });
  expect(await sendEmail({ ...input, idempotencyKey: 'outbox/2' })).toEqual({ ok: false, error: 'validation_error' });
  sendMock.mockRejectedValueOnce(new Error('socket hang up'));
  expect(await sendEmail({ ...input, idempotencyKey: 'outbox/3' })).toEqual({ ok: false, error: 'NETWORK' });
  const logged = JSON.stringify(error.mock.calls);
  expect(logged).not.toContain('pepe@example.com');
  expect(logged).not.toContain('Hola');
  expect(logged).toContain('outbox/2');
});

it('invalid_idempotent_request: la clave ya se usó, así que cuenta como ya enviado (no es un fallo)', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_123');
  sendMock.mockResolvedValueOnce({ data: null, error: { name: 'invalid_idempotent_request', message: 'Same idempotency key used with a different payload' } });
  const { sendEmail } = await import('./send');
  expect(await sendEmail({ ...input, idempotencyKey: 'outbox/9' })).toEqual({ ok: true, duplicate: true });
});

it('concurrent_idempotent_requests y rate_limit_exceeded: códigos propios, se reintentan como cualquier fallo', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_123');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { sendEmail } = await import('./send');
  sendMock.mockResolvedValueOnce({ data: null, error: { name: 'concurrent_idempotent_requests', message: 'x' } });
  expect(await sendEmail(input)).toEqual({ ok: false, error: 'CONCURRENT' });
  sendMock.mockResolvedValueOnce({ data: null, error: { name: 'rate_limit_exceeded', message: 'x' } });
  expect(await sendEmail(input)).toEqual({ ok: false, error: 'RATE_LIMIT' });
});

it('un fallo al pintar la plantilla es RENDER, no NETWORK, y no se llama a Resend', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_123');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  renderMock.mockRejectedValueOnce(new Error('boom pepe@example.com'));
  const { sendEmail } = await import('./send');
  expect(await sendEmail({ ...input, idempotencyKey: 'outbox/4' })).toEqual({ ok: false, error: 'RENDER' });
  expect(sendMock).not.toHaveBeenCalled();
  expect(JSON.stringify(error.mock.calls)).not.toContain('pepe@example.com');
});
