import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRAND } from '@/config/brand';

vi.mock('server-only', () => ({}));

const base = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
  SUPABASE_SECRET_KEY: 'sb_secret_x',
  NEXT_PUBLIC_SITE_URL: 'https://mesa.example.com/',
};

afterEach(() => vi.unstubAllEnvs());

it('lee y normaliza las variables', async () => {
  for (const [k, v] of Object.entries(base)) vi.stubEnv(k, v);
  vi.stubEnv('EMAIL_FROM', '');
  const { serverEnv, siteUrl } = await import('./env');
  expect(serverEnv().EMAIL_FROM).toBe(`${BRAND.productName} <onboarding@resend.dev>`);
  expect(siteUrl()).toBe('https://mesa.example.com');
});

it('falla con un mensaje claro si falta algo', async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  const { serverEnv } = await import('./env');
  expect(() => serverEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
});

it('isRealDeploy: cualquier VERCEL_ENV (también las previews) o, sin él, NODE_ENV=production', async () => {
  const { isRealDeploy } = await import('./env');
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('VERCEL_ENV', 'preview');
  expect(isRealDeploy()).toBe(true);
  vi.stubEnv('VERCEL_ENV', 'production');
  expect(isRealDeploy()).toBe(true);
  vi.stubEnv('VERCEL_ENV', undefined);
  expect(isRealDeploy()).toBe(false);
  vi.stubEnv('NODE_ENV', 'production');
  expect(isRealDeploy()).toBe(true);
});

describe('isProductionDeploy', () => {
  it('manda VERCEL_ENV si existe', async () => {
    const { isProductionDeploy } = await import('./env');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(isProductionDeploy()).toBe(false);
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(isProductionDeploy()).toBe(true);
    vi.stubEnv('NODE_ENV', 'development');
    expect(isProductionDeploy()).toBe(true);
  });

  it('sin VERCEL_ENV usa NODE_ENV', async () => {
    const { isProductionDeploy } = await import('./env');
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('NODE_ENV', 'production');
    expect(isProductionDeploy()).toBe(true);
    vi.stubEnv('NODE_ENV', 'development');
    expect(isProductionDeploy()).toBe(false);
    vi.stubEnv('NODE_ENV', 'test');
    expect(isProductionDeploy()).toBe(false);
  });
});

it('emailConfigured depende de RESEND_API_KEY', async () => {
  const { emailConfigured } = await import('./env');
  vi.stubEnv('RESEND_API_KEY', '');
  expect(emailConfigured()).toBe(false);
  vi.stubEnv('RESEND_API_KEY', 're_123');
  expect(emailConfigured()).toBe(true);
});

describe('variables del Hito 4B (se leen al usarlas)', () => {
  it('MANAGE_TOKEN_SECRET: obligatoria en producción; en desarrollo hay una fija; corta, error', async () => {
    const { manageTokenSecret } = await import('./env');
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('MANAGE_TOKEN_SECRET', '');
    expect(manageTokenSecret().length).toBeGreaterThanOrEqual(32);
    vi.stubEnv('MANAGE_TOKEN_SECRET', 'corta');
    expect(() => manageTokenSecret()).toThrow(/MANAGE_TOKEN_SECRET/);
    vi.stubEnv('MANAGE_TOKEN_SECRET', 'x'.repeat(32));
    expect(manageTokenSecret()).toBe('x'.repeat(32));
    vi.stubEnv('MANAGE_TOKEN_SECRET', '');
    // Con VERCEL_ENV (production o preview) y sin secreto real, no hay valor de desarrollo.
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(() => manageTokenSecret()).toThrow(/MANAGE_TOKEN_SECRET/);
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(() => manageTokenSecret()).toThrow(/MANAGE_TOKEN_SECRET/);
  });

  it('CRON_SECRET: null si falta o es corta', async () => {
    const { cronSecret } = await import('./env');
    vi.stubEnv('CRON_SECRET', '');
    expect(cronSecret()).toBeNull();
    vi.stubEnv('CRON_SECRET', 'corta');
    expect(cronSecret()).toBeNull();
    vi.stubEnv('CRON_SECRET', 'c'.repeat(40));
    expect(cronSecret()).toBe('c'.repeat(40));
  });

  it('Turnstile: las del entorno; si faltan, las de prueba solo sin VERCEL_ENV y ninguna en production ni en preview', async () => {
    const { turnstileKeys, TURNSTILE_TEST_SECRET_KEY, TURNSTILE_TEST_SITE_KEY } = await import('./env');
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    vi.stubEnv('VERCEL_ENV', undefined);
    expect(turnstileKeys()).toEqual({ siteKey: TURNSTILE_TEST_SITE_KEY, secretKey: TURNSTILE_TEST_SECRET_KEY });
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(turnstileKeys()).toBeNull();
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(turnstileKeys()).toBeNull();
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '0x4AAA');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '0x4BBB');
    expect(turnstileKeys()).toEqual({ siteKey: '0x4AAA', secretKey: '0x4BBB' });
  });

  it('importar env sin ninguna de las variables nuevas no lanza (el build no las necesita)', async () => {
    for (const k of ['MANAGE_TOKEN_SECRET', 'CRON_SECRET', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'RESERVATIONS_FROM_ADDRESS']) {
      vi.stubEnv(k, undefined);
    }
    vi.resetModules();
    await expect(import('@/lib/env')).resolves.toBeDefined();
  });

  it('RESERVATIONS_FROM_ADDRESS: por defecto reservas@fbytesolutions.com; si no es un email, error', async () => {
    const { reservationsFromAddress } = await import('./env');
    vi.stubEnv('RESERVATIONS_FROM_ADDRESS', '');
    expect(reservationsFromAddress()).toBe('reservas@fbytesolutions.com');
    vi.stubEnv('RESERVATIONS_FROM_ADDRESS', 'reservas@mesa.example.com');
    expect(reservationsFromAddress()).toBe('reservas@mesa.example.com');
    vi.stubEnv('RESERVATIONS_FROM_ADDRESS', 'Mesa <x>');
    expect(() => reservationsFromAddress()).toThrow(/RESERVATIONS_FROM_ADDRESS/);
  });
});
