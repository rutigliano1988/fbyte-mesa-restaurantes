import { expect, test } from '@playwright/test';
import { createWorld, madridDate, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('el cliente cancela con el enlace del email', async ({ page }) => {
  // Pasado mañana a las 21:00: lejos del límite de cancelación (2 horas por defecto).
  const { id, token } = await w.createOnlineReservation({ date: madridDate(2), minute: 21 * 60, party: 2 });
  await page.goto(`/${w.slug}/reserva/${token}`);
  await page.getByRole('button', { name: 'Cancelar reserva' }).click();
  await page.getByRole('button', { name: 'Sí, cancelarla' }).click();
  await expect(page.getByText('Reserva cancelada.')).toBeVisible();

  const row = (await w.reservations()).find((r) => r.id === id);
  expect(row?.status).toBe('cancelled_customer');
});
