import { expect, test } from '@playwright/test';
import { hint, visit } from './helpers';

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

test('in a narrow window the drawer gets out of the way of what is taken from it', async ({ page }) => {
  await page.setViewportSize({ width: 620, height: 800 });
  await page.goto('./#/sandbox?new=empty');
  const bench = (await page.getByRole('application', { name: /Workbench/ }).boundingBox())!;
  const drawer = page.getByRole('complementary', { name: 'Parts drawer' });
  const take = async (part: RegExp): Promise<void> => {
    await page.getByRole('button', { name: 'Parts drawer' }).click();
    const { x, y } = (await page.getByRole('button', { name: part }).boundingBox())!;
    await page.mouse.move(x + 20, y + 20);
    await page.mouse.down();
  };
  // Pulled out, to a place where the drawer was a moment ago…
  await take(/^Battery:/);
  await page.mouse.move(bench.x + 60, bench.y + 400, { steps: 6 });
  await page.mouse.up();
  await expect(drawer).toHaveCount(0);
  await expect(hint(page)).toContainText('B2');
  // …or with one click there and one here.
  await take(/^Multimeter:/);
  await page.mouse.up();
  await expect(drawer).toHaveCount(0);
  await page.mouse.click(bench.x + 90, bench.y + 460);
  await expect(hint(page)).toContainText('M1');
  await expect(page.getByRole('button', { name: /^Undo Place multimeter/ })).toBeVisible();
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
  await visit(page, 'LED1');
  await expect(page.getByRole('region', { name: 'Live readings' })).toContainText(/1[45]\.\d mA/);
  // P switches it off again.
  await page.getByRole('application', { name: /Workbench/ }).focus();
  await page.keyboard.press('p');
  await expect(page.getByRole('button', { name: 'Power on' })).toBeVisible();
});
