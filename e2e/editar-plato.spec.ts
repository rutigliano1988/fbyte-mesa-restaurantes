import { devices, expect, test } from '@playwright/test';
import { login } from './support/panel';
import { createWorld, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('cambia el precio de un plato y la carta pública del móvil lo enseña', async ({ page, browser }) => {
  await login(page, w.admin.email, w.admin.password);
  await page.goto(`/panel/${w.restaurantId}/menu/platos/${w.dishId}`);
  await page.getByLabel('Precio 1: importe (€)').fill('9,75');
  await page.getByRole('button', { name: 'Guardar plato' }).click();
  // El aviso del formulario («Plato guardado.») sale en una región aria-live, sin role="status".
  await expect(page.getByText('Plato guardado.')).toBeVisible();

  const mobile = await browser.newContext({ ...devices['Pixel 7'], locale: 'es-ES' });
  const carta = await mobile.newPage();
  await carta.goto(`/${w.slug}/menu`);
  const dish = carta.getByRole('listitem').filter({ hasText: 'Croquetas E2E' });
  await expect(dish).toContainText(/9,75\s€/);
  await mobile.close();
});
