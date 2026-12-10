import { expect, test } from '@playwright/test';

test('the first circuit opens wired up, and parts can be added, undone and shared', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await expect(page.getByRole('application', { name: /Workbench/ })).toBeVisible();
  await expect(page.getByText('The wiring looks complete.')).toBeVisible();
  await expect(page.getByText('4 parts', { exact: true })).toBeVisible();

  // Keyboard placing: focus a drawer card and press Enter.
  await page.getByRole('button', { name: /^Resistor:/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^1 selected · 5 parts$/)).toBeVisible();
  // A resistor dropped in the middle of the view touches nothing yet: a gentle note, not a problem.
  await expect(page.getByText(/Nothing wrong so far|thing(s)? to check/)).toBeVisible();

  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(page.getByText('4 parts', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Share' }).click();
  const link = await page.getByRole('textbox', { name: 'Link' }).inputValue();
  expect(link).toContain('#/sandbox?build=');
  await page.keyboard.press('Escape');

  await page.goto(link);
  await expect(page.getByText(/You opened a shared circuit/)).toBeVisible();
  await expect(page.getByText('4 parts', { exact: true })).toBeVisible();
});

test('the circuit survives a reload', async ({ page }) => {
  await page.goto('./#/sandbox?new=empty');
  await expect(page.getByText('2 parts', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^LED:/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/3 parts$/)).toBeVisible();
  await expect(page.getByText('Autosaved')).toBeVisible({ timeout: 5000 });
  await page.reload();
  await expect(page.getByText('3 parts', { exact: true })).toBeVisible();
});

test('switching the bench on lights the first LED with about 15 mA', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  // Visit the parts with ] until the LED is in the inspector.
  await page.getByRole('application', { name: /Workbench/ }).focus();
  const label = page.getByRole('textbox', { name: 'Label' });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(']');
    if ((await label.count()) && (await label.inputValue()) === 'LED1') break;
  }
  await expect(label).toHaveValue('LED1');
  await expect(page.getByRole('region', { name: 'Live readings' })).toContainText(/1[45]\.\d mA/);
  // P switches it off again.
  await page.getByRole('application', { name: /Workbench/ }).focus();
  await page.keyboard.press('p');
  await expect(page.getByRole('button', { name: 'Power on' })).toBeVisible();
});
