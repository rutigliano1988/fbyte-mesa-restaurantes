import { mkdir } from 'node:fs/promises';
import { devices, expect, type Page, test } from '@playwright/test';
import sharp from 'sharp';
import { login } from '../../e2e/support/panel';

// Capturas de la portada, sacadas de la demo. SCREENSHOTS_RESET=1 la reinicia antes (si no hay demo, la crea).
const OUT = 'public/landing';

async function webp(page: Page, name: string, width: number): Promise<void> {
  const png = await page.screenshot();
  await sharp(png).resize({ width }).webp({ quality: 80 }).toFile(`${OUT}/${name}.webp`);
}

test('capturas de la portada', async ({ browser }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Faltan E2E_ADMIN_EMAIL y E2E_ADMIN_PASSWORD en .env.e2e');
  await mkdir(OUT, { recursive: true });

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await desktop.newPage();
  await login(page, email, password);
  await page.goto('/admin');
  const panelLink = page.getByRole('link', { name: 'Abrir su panel' });
  if (process.env.SCREENSHOTS_RESET === '1' || (await panelLink.count()) === 0) {
    await page.getByRole('button', { name: /^(Reiniciar|Crear) la demo$/ }).click();
    await page.getByRole('button', { name: 'Sí, reiniciar la demo' }).click();
    await expect(page.getByText('Demo reiniciada con datos nuevos de hoy.')).toBeVisible({ timeout: 120_000 });
    await page.reload();
  }
  const panel = await panelLink.getAttribute('href');
  if (!panel) throw new Error('No encuentro el enlace al panel de la demo');

  await page.goto(`${panel}/reservas`);
  await page.waitForLoadState('networkidle');
  await webp(page, 'panel-reservas', 1280);
  await page.goto(`${panel}/estadisticas`);
  await page.waitForLoadState('networkidle');
  await webp(page, 'panel-estadisticas', 1280);

  // Imagen para redes: el panel de reservas a 1200×630.
  const og = await browser.newContext({ viewport: { width: 1200, height: 630 } });
  const ogPage = await og.newPage();
  await login(ogPage, email, password);
  await ogPage.goto(`${panel}/reservas`);
  await ogPage.waitForLoadState('networkidle');
  await sharp(await ogPage.screenshot()).jpeg({ quality: 82 }).toFile(`${OUT}/og.jpg`);

  const mobile = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await mobile.newPage();
  await phone.goto('/demo/menu');
  await phone.waitForLoadState('networkidle');
  await webp(phone, 'carta-movil', 824);
  await phone.goto('/demo');
  await phone.waitForLoadState('networkidle');
  await webp(phone, 'miniweb-movil', 824);

  await Promise.all([desktop.close(), og.close(), mobile.close()]);
});
