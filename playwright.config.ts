import { defineConfig, devices } from '@playwright/test';
import { E2E_PORT, E2E_SITE_URL, e2eEnv } from './e2e/support/env';

e2eEnv();

// En el contenedor de Claude Code el navegador sale por el proxy (y Node, con NODE_USE_ENV_PROXY=1).
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const serverEnv = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined));

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { baseURL: E2E_SITE_URL, locale: 'es-ES', timezoneId: 'Europe/Madrid', trace: 'off', proxy },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm build && pnpm start -p ${E2E_PORT}`,
    url: `${E2E_SITE_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    env: serverEnv,
  },
});
