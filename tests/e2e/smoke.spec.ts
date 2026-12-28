import { expect, test } from '@playwright/test';
import { visit } from './helpers';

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

test('the self-test is there before the rest of the app', async ({ page }) => {
  let arrive = (): void => {};
  const wait = new Promise<void>((done) => (arrive = done));
  await page.route('**/Pages-*.js', async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto('./');
  await expect(page.getByText('COPPER SANDBOX BENCH')).toBeVisible();
  // Somebody in a hurry has to wait a little. (There is a word about it, not an empty screen.)
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('Warming up');
  arrive();
  await expect(page.getByRole('navigation', { name: 'Start menu' })).toBeVisible();
});

test('a bad connection is explained, and trying again helps', async ({ page }) => {
  await page.route('**/Pages-*.js', (route) => route.abort());
  await page.goto('./#/sandbox?new=first');
  await expect(page.getByRole('heading', { name: 'Bad connection' })).toBeVisible();
  await page.unroute('**/Pages-*.js');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('application', { name: /Workbench/ })).toBeVisible();
});

test('the circuit runs even if its worker cannot be loaded', async ({ page }) => {
  await page.route('**/worker-*.js', (route) => route.abort());
  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: 'Power on' }).click();
  await visit(page, 'LED1');
  await expect(page.getByText(/^15\.\d mA/).first()).toBeVisible();
  await expect(page.getByText(/simulation (crashed|stopped)/)).toHaveCount(0);
});
