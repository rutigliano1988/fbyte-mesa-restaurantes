import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Mismo servidor que las E2E (next build + start contra el proyecto de desarrollo), otra carpeta.
export default defineConfig({ ...base, testDir: './scripts/screenshots', testMatch: '*.capture.ts', timeout: 180_000 });
