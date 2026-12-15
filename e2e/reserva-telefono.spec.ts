import { expect, test } from '@playwright/test';
import { login } from './support/panel';
import { createWorld, madridDate, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('el restaurante apunta una reserva que llega por teléfono', async ({ page }) => {
  const day = madridDate(3);
  await login(page, w.admin.email, w.admin.password);
  await page.goto(`/panel/${w.restaurantId}/reservas/nueva`);
  await page.getByLabel('Personas').fill('4');
  await page.getByLabel('Fecha').fill(day);
  await page.getByLabel('Hora').fill('21:00');
  await page.getByLabel('Teléfono').fill('600765432');
  await page.getByLabel('Nombre').fill('Andrés E2E');
  await page.getByRole('button', { name: 'Guardar reserva' }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/${w.restaurantId}/reservas\\?fecha=${day}&aviso=creada`));
  await expect(page.getByText('Andrés E2E')).toBeVisible();

  const rows = await w.reservations();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ source: 'phone', party_size: 4, status: 'confirmed' });
});
