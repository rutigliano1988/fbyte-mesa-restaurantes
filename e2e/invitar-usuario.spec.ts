import { expect, test } from '@playwright/test';
import { login } from './support/panel';
import { createWorld, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  // En producción solo FByte ve el enlace de la invitación (sin email configurado no hay otra forma de cogerlo).
  w = await createWorld({ adminIsPlatformAdmin: true });
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('el administrador invita a alguien de sala y esa persona crea su acceso', async ({ page, browser }) => {
  const email = `${w.prefix}-sala@example.com`;
  await login(page, w.admin.email, w.admin.password);
  await page.goto(`/panel/${w.restaurantId}/usuarios`);
  await page.getByLabel('Email').fill(email);
  // exact: cada miembro tiene un selector «Rol de <nombre>» (solo para lectores) y «Rol» a secas casaría con todos.
  await page.getByLabel('Rol', { exact: true }).selectOption({ label: 'Sala/Recepción' });
  await page.getByRole('button', { name: 'Enviar invitación' }).click();
  const link = await page.getByLabel('Enlace de invitación').inputValue();
  expect(link).toMatch(/\/invitacion\/[^/]+$/);

  const guest = await browser.newContext();
  const invited = await guest.newPage();
  await invited.goto(link);
  await invited.getByLabel('Tu nombre').fill('Sala E2E');
  await invited.getByLabel('Contraseña').fill(`${w.prefix}-Otra-clave-1`);
  await invited.getByRole('button', { name: 'Crear mi acceso' }).click();
  await expect(invited).toHaveURL(new RegExp(`/panel/${w.restaurantId}$`));
  await guest.close();

  const members = await w.db.from('restaurant_members').select('role').eq('restaurant_id', w.restaurantId);
  expect((members.data ?? []).map((m) => m.role).sort()).toEqual(['admin', 'staff']);
});
