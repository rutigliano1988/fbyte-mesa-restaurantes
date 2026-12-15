import { expect, test } from '@playwright/test';

test('la portada y el login cargan', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu restaurante, en un solo panel.');
  await expect(page.getByRole('link', { name: 'Ver la demo' })).toHaveAttribute('href', '/demo');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
});
