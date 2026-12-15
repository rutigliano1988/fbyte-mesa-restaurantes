import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Mismo servidor que las E2E (next build + start contra el proyecto de desarrollo), otra carpeta.
// Chromium pinta los <input type=date> con el idioma de su interfaz, no con el `locale` del contexto:
// --lang solo no basta en Linux; hace falta también LANG/LANGUAGE en el proceso del navegador.
export default defineConfig({
  ...base,
  testDir: './scripts/screenshots',
  testMatch: '*.capture.ts',
  timeout: 180_000,
  use: {
    ...base.use,
    launchOptions: {
      ...base.use?.launchOptions,
      args: ['--lang=es-ES'],
      env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es' },
    },
  },
});
