import { devices, expect, test } from '@playwright/test';
import { createWorld, madridDate, type World } from './support/world';

test.use({ ...devices['Pixel 7'] });

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('un cliente reserva desde el móvil y la reserva queda confirmada', async ({ page }) => {
  const day = madridDate(1);
  await page.goto(`/${w.slug}/reservar`);
  await page.getByLabel('Personas').selectOption('2');
  const cell = page.locator(`[data-date="${day}"]`);
  // El calendario abre en el mes de hoy: si mañana cae en el mes siguiente, hay que pasar de mes.
  if (!(await cell.isVisible())) await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await cell.click();
  await expect(cell).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('group', { name: 'Cena' }).getByRole('button').first().click();
  await page.getByLabel('Nombre').fill('Lucía E2E');
  await page.getByLabel('Email').fill(`${w.prefix}-lucia@example.com`);
  await page.getByLabel('Teléfono').fill('600123456');
  await page.getByLabel('He leído la información de privacidad y la acepto.').check();
  // Turnstile tarda un poco en dar su token: sin él, «Reservar» responde que no ha podido comprobar que no eres un robot.
  await expect(page.locator('[name="cf-turnstile-response"]')).not.toHaveValue('');
  await page.getByRole('button', { name: 'Reservar' }).click();
  await expect(page.getByText('Reserva confirmada')).toBeVisible();

  const rows = await w.reservations();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: 'confirmed', source: 'online', party_size: 2 });
});
