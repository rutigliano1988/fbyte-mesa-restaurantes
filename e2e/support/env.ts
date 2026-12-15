import { existsSync } from 'node:fs';

/** El proyecto de producción. Las E2E crean y borran datos: nunca contra él. */
const PRODUCTION_REF = 'mxwrxzahchirzzoexgta';
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
const TURNSTILE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';
export const E2E_PORT = 3100;
export const E2E_SITE_URL = `http://localhost:${E2E_PORT}`;

export type E2EEnv = { supabaseUrl: string; secretKey: string; manageTokenSecret: string };

/** Carga .env.e2e, comprueba las variables y deja process.env listo para `next build` + `next start`. */
export function e2eEnv(): E2EEnv {
  if (existsSync('.env.e2e')) process.loadEnvFile('.env.e2e');
  const required = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'MANAGE_TOKEN_SECRET'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) throw new Error(`Faltan en .env.e2e: ${missing.join(', ')}. Copia .env.e2e.example.`);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
  if (supabaseUrl.includes(PRODUCTION_REF)) {
    throw new Error('Las E2E nunca van contra producción: NEXT_PUBLIC_SUPABASE_URL es el proyecto de producción.');
  }
  const manageTokenSecret = process.env.MANAGE_TOKEN_SECRET as string;
  if (manageTokenSecret.length < 32) throw new Error('MANAGE_TOKEN_SECRET tiene que tener 32 caracteres o más.');
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: E2E_SITE_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_TEST_SITE_KEY,
    TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET_KEY,
    // Vacía a propósito: sin clave de Resend no sale ningún email (y Next no coge la de .env.local).
    RESEND_API_KEY: '',
  });
  return { supabaseUrl, secretKey: process.env.SUPABASE_SECRET_KEY as string, manageTokenSecret };
}
