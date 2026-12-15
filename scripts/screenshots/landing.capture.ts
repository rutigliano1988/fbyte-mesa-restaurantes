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

// El admin de FByte entra al panel en modo soporte (solo lectura): se ocultan la etiqueta, su email y el aviso para que no salgan en las capturas públicas.
// Si no hay modo soporte (p. ej. con una cuenta miembro), los elementos no existen y no hace nada.
async function hideSupportMode(page: Page, email: string): Promise<void> {
  const ocultar = (els: Element[]) => els.forEach((el) => ((el as HTMLElement).style.visibility = 'hidden'));
  // Con visibility hidden la cabecera no se descoloca.
  await page.getByText('Modo soporte', { exact: true }).evaluateAll(ocultar);
  await page.getByText(email, { exact: true }).evaluateAll(ocultar);
  // El aviso se quita entero con su contenedor, para no dejar hueco; el ancestro más alto sin <main> nunca arrastra la página.
  const aviso = page.getByText('en modo solo lectura');
  await aviso.locator('xpath=ancestor::div[not(.//main)][last()]').evaluateAll((els) => els.forEach((el) => el.remove()));
  await expect(page.getByText('Modo soporte', { exact: true })).toBeHidden();
  await expect(page.getByText(email, { exact: true })).toBeHidden();
  await expect(aviso).toBeHidden();
}

// Móviles de los clientes de la demo (inventados, pero con forma real): no deben salir en las capturas públicas.
// Formato del panel (formatPhoneDisplay): '610 00 74 22'; se admiten también pegado y con +34.
const PHONE_SRC = String.raw`(?:\+34\s?)?[6-9]\d{2}(?: ?\d{2}){3}`;

// En «Online · 610 00 74 22» el número comparte nodo de texto con el « · »: se reescribe el texto para que quede «Online», sin separador colgando.
async function hidePhones(page: Page): Promise<void> {
  // Solo se miran nodos de texto sueltos (no aria-label ni texto de filas enteras) y con el número aislado, para no confundir cifras de estadísticas.
  const restantes = await page.evaluate((src) => {
    const conSeparador = new RegExp(`\\s*·\\s*${src}`, 'g');
    const suelto = new RegExp(`(?<![\\d.,+])${src}(?![\\d.,])`, 'g');
    const visibles: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const texto = n.nodeValue ?? '';
      const nuevo = texto.replace(conSeparador, '').replace(suelto, '');
      if (nuevo !== texto) n.nodeValue = nuevo;
      if (new RegExp(`(?<![\\d.,+])${src}(?![\\d.,])`).test(n.nodeValue ?? '')) visibles.push('(número de teléfono visible)');
    }
    return visibles;
  }, PHONE_SRC);
  // Si el formato cambia y el número vuelve a salir, que falle en vez de colarse en la portada (no se vuelca el texto al log).
  expect(restantes).toEqual([]);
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
  await expect(page.getByText('En directo: los cambios de otros dispositivos salen solos.')).toBeVisible({ timeout: 30_000 });
  await hideSupportMode(page, email);
  await hidePhones(page);
  await webp(page, 'panel-reservas', 1280);
  await page.goto(`${panel}/estadisticas`);
  await page.waitForLoadState('networkidle');
  await hideSupportMode(page, email);
  await hidePhones(page);
  await webp(page, 'panel-estadisticas', 1280);

  // Imagen para redes: el panel de reservas a 1200×630.
  const og = await browser.newContext({ viewport: { width: 1440, height: 756 } });
  const ogPage = await og.newPage();
  await login(ogPage, email, password);
  await ogPage.goto(`${panel}/reservas`);
  await ogPage.waitForLoadState('networkidle');
  await expect(ogPage.getByText('En directo: los cambios de otros dispositivos salen solos.')).toBeVisible({ timeout: 30_000 });
  await hideSupportMode(ogPage, email);
  await hidePhones(ogPage);
  // Encuadre: sin scroll, con cabecera de marca; la primera reserva debe caber entera en el viewport (1440×756, proporción 40:21 como 1200×630).
  const fila = await ogPage.locator('main li').first().boundingBox();
  if (!fila || fila.y + fila.height > 756) throw new Error(`La primera reserva no cabe entera en 1440×756 (acaba en y=${Math.round((fila?.y ?? 0) + (fila?.height ?? 0))})`);
  await sharp(await ogPage.screenshot()).resize(1200, 630).jpeg({ quality: 82 }).toFile(`${OUT}/og.jpg`);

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
