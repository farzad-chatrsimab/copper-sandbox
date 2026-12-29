import { expect, test, type Page } from '@playwright/test';
import { visit } from './helpers';

const panel = (page: Page) => page.getByRole('region', { name: 'Problems', exact: true });

/** The first circuit with 10 Ω where its LED needs hundreds, switched on until the LED burns out. */
async function burnTheLed(page: Page): Promise<void> {
  await page.goto('./#/sandbox?new=first');
  await visit(page, 'R1');
  const ohms = page.getByRole('textbox', { name: 'Resistance' });
  await ohms.fill('10');
  await ohms.press('Enter');
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(page.getByRole('status')).toContainText('LED1 burned out');
}

test('an LED with too small a resistor burns out, says why, and the suggested fix works', async ({
  page,
}) => {
  await burnTheLed(page);
  await page.getByRole('button', { name: 'Why?' }).click();
  await expect(panel(page)).toContainText('R1 (10 Ω) let too much through.');
  // 9 V less the LED's 1.9 V leaves 7.1 V, and 7.1 V ÷ 20 mA = 355 Ω: 390 Ω is the next size up.
  await expect(panel(page)).toContainText(/7\.1\sV ÷ 20\smA = 355\sΩ/);
  await panel(page).getByRole('button', { name: 'Change R1 to 390 Ω and replace LED1' }).click();

  // It never stopped running, and now the LED is lit with (9 V − 1.9 V) ÷ 390 Ω ≈ 18 mA.
  await expect(page.getByText('The wiring looks complete.')).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await visit(page, 'LED1');
  await expect(page.getByRole('region', { name: 'Live readings' })).toContainText(/1[78](\.\d)? mA/);

  // One step back: the old resistor, and the burnt LED.
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(panel(page)).toContainText('LED1 burned out');
});

test('a burnt part is still burnt after a reload, until it is replaced', async ({ page }) => {
  await burnTheLed(page);
  await page.getByRole('button', { name: 'Power off' }).click();
  // Switched off, there is still time to read why.
  await expect(panel(page)).toContainText('LED1 burned out');
  await expect(page.getByText('Autosaved')).toBeVisible({ timeout: 5000 });
  await page.reload();
  await panel(page)
    .getByRole('button', { name: /1 thing to check/ })
    .click();
  await expect(panel(page)).toContainText('LED1 is broken');
  await panel(page).getByRole('button', { name: 'Replace LED1' }).click();
  await expect(page.getByText('The wiring looks complete.')).toBeVisible();
});

test('rewinding to before a part broke makes it whole again', async ({ page }) => {
  await burnTheLed(page);
  await page.getByRole('slider', { name: 'Timeline' }).focus();
  await page.keyboard.press('Home');
  await expect(panel(page)).not.toContainText('LED1 burned out');
  // And forward again: what happened, happened.
  await page.getByRole('button', { name: 'Now', exact: true }).click();
  await expect(panel(page)).toContainText('LED1 burned out');
});
