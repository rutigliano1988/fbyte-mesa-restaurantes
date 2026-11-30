import 'server-only';
import { z } from 'zod';
import { BRAND } from '@/config/brand';

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.url(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().min(3).default(`${BRAND.productName} <onboarding@resend.dev>`),
});

export type ServerEnv = z.infer<typeof schema>;

export function serverEnv(): ServerEnv {
  const parsed = schema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || undefined,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || undefined,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
    RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
    EMAIL_FROM: process.env.EMAIL_FROM || undefined,
  });
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Faltan o son incorrectas estas variables de entorno: ${keys}. Revisa .env.example.`);
  }
  return parsed.data;
}

export function siteUrl(): string {
  return serverEnv().NEXT_PUBLIC_SITE_URL.replace(/\/+$/, '');
}

/** Producción real: VERCEL_ENV manda si existe (las previews no son producción); si no, NODE_ENV. */
export function isProductionDeploy(): boolean {
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv) return vercelEnv === 'production';
  return process.env.NODE_ENV === 'production';
}

/** Hay clave de Resend, así que los emails se envían de verdad. */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

// Hito 4B ------------------------------------------------------------------------------------------------------
// Se leen al usarlas (nunca en el build): así `pnpm build` no necesita ningún secreto.

/** En Vercel (production o preview) no hay valores de desarrollo: solo valen en local y en las pruebas. */
function isVercelDeploy(): boolean {
  return Boolean(process.env.VERCEL_ENV);
}

/** Despliegue de verdad (Vercel, production o preview, o NODE_ENV=production): sin valores de desarrollo ni envíos fingidos. */
export function isRealDeploy(): boolean {
  return isVercelDeploy() || isProductionDeploy();
}

/** Solo para desarrollo y pruebas (sin VERCEL_ENV): en Vercel falta la variable y se avisa. */
const DEV_MANAGE_TOKEN_SECRET = 'solo-desarrollo-no-usar-en-produccion-0123456789';

/** Claves de prueba oficiales de Cloudflare Turnstile: siempre aprueban. */
export const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
export const TURNSTILE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';

/**
 * Secreto de los enlaces de los comensales (HMAC). Al menos 32 caracteres. En producción es obligatorio; en
 * desarrollo, si falta, se usa uno fijo. Cambiarlo invalida todos los enlaces enviados.
 */
export function manageTokenSecret(): string {
  const value = process.env.MANAGE_TOKEN_SECRET ?? '';
  if (value.length >= 32) return value;
  if (isRealDeploy() || value !== '') {
    throw new Error('Falta MANAGE_TOKEN_SECRET (o tiene menos de 32 caracteres). Revisa .env.example.');
  }
  return DEV_MANAGE_TOKEN_SECRET;
}

/** Clave con la que pg_cron llama a /api/cron/hourly. null si no está (la ruta responde 503). */
export function cronSecret(): string | null {
  const value = process.env.CRON_SECRET ?? '';
  return value.length >= 32 ? value : null;
}

/**
 * Claves de Turnstile. Con las dos variables, esas; sin ellas, en local y en pruebas (sin VERCEL_ENV), las de
 * prueba de Cloudflare; en Vercel (production o preview), null (el alta online se rechaza con un mensaje claro).
 */
export function turnstileKeys(): { siteKey: string; secretKey: string } | null {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
  const secretKey = process.env.TURNSTILE_SECRET_KEY ?? '';
  if (siteKey && secretKey) return { siteKey, secretKey };
  if (isRealDeploy()) return null;
  return { siteKey: TURNSTILE_TEST_SITE_KEY, secretKey: TURNSTILE_TEST_SECRET_KEY };
}

/** Remitente de los emails de reservas (el nombre visible se compone por restaurante). */
export function reservationsFromAddress(): string {
  const value = (process.env.RESERVATIONS_FROM_ADDRESS ?? '').trim();
  if (value === '') return 'reservas@fbytesolutions.com';
  if (!z.email().safeParse(value).success) {
    throw new Error('RESERVATIONS_FROM_ADDRESS no es un email válido. Revisa .env.example.');
  }
  return value;
}
