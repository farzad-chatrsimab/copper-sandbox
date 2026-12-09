import { expect, test } from '@playwright/test';

test('boots into the start menu', async ({ page }) => {
  await page.goto('./');
  // Skip the bench self-test.
  await page.keyboard.press('Space');
  await expect(page.getByRole('navigation', { name: 'Start menu' })).toBeVisible();
  await expect(page.getByRole('link', { name: /First circuit/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /COPPER/ })).toBeVisible();
});

test('settings persist across reloads', async ({ page }) => {
  await page.goto('./#/settings');
  const crt = page.getByLabel('CRT effect (scanlines and glow)');
  await crt.uncheck();
  await page.getByRole('radio', { name: /Electron flow/ }).click();
  await page.reload();
  await expect(page.getByLabel('CRT effect (scanlines and glow)')).not.toBeChecked();
  await expect(page.getByRole('radio', { name: /Electron flow/ })).toHaveAttribute('aria-checked', 'true');
});

test('unknown pages explain themselves', async ({ page }) => {
  await page.goto('./#/nowhere');
  await expect(page.getByRole('heading', { name: 'Open circuit' })).toBeVisible();
});
