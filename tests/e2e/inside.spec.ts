import { expect, test, type Page } from '@playwright/test';
import { CircuitBuilder } from '../../src/engine';
import { encodeCircuit } from '../../src/ui/state/share';

const dock = (page: Page) => page.getByRole('region', { name: /^Inside / });
const look = (page: Page) => page.getByRole('button', { name: 'Look inside' });
const bench = (page: Page) => page.getByRole('application', { name: /Workbench/ });

/** Select parts with the keyboard until the one with this label is reached. */
async function select(page: Page, label: string): Promise<void> {
  await bench(page).focus();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(']');
    const field = page.getByRole('textbox', { name: 'Label' });
    if ((await field.count()) && (await field.inputValue()) === label) return;
  }
  throw new Error(`No part is called ${label}`);
}

/** How many different colours a canvas shows (1 when nothing was drawn). */
const colours = (page: Page) =>
  dock(page)
    .locator('canvas')
    .first()
    .evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      const seen = new Set<number>();
      for (let i = 0; i < data.length; i += 4)
        seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
      return seen.size;
    });

test('looking inside the LED of the first circuit', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await expect(bench(page)).toBeVisible();
  await select(page, 'LED1');
  await expect(dock(page)).toHaveCount(0);
  await look(page).click();
  await expect(look(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(dock(page)).toHaveAccessibleName('Inside LED1');
  await expect(dock(page)).toContainText('The power is off');
  expect(await colours(page)).toBeGreaterThan(6);

  // With the power on it tells how many bits of light there are, and what follows from the colour.
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(dock(page)).toContainText('every time a bit of light flies off');
  await expect(dock(page)).toContainText('1240 ÷ 630 = 1.97 electronvolts');
  await expect(dock(page).getByRole('img')).toHaveAccessibleName(/^A diode in which .* flies off/);
  await expect(dock(page).getByRole('list', { name: 'What is in the picture' })).toContainText('An electron');

  // It follows the selection, and stays when something without an inside is selected.
  await select(page, 'R1');
  await expect(dock(page)).toHaveAccessibleName('Inside R1');
  await expect(dock(page)).toContainText('V = I × R');
  await page.keyboard.press('Escape');
  await expect(dock(page)).toHaveAccessibleName('Inside R1');
  await dock(page).getByRole('button', { name: 'Close the close-up' }).click();
  await expect(dock(page)).toHaveCount(0);
});

test('the I key opens and closes it, and Escape does from inside', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await expect(bench(page)).toBeVisible();
  await bench(page).focus();
  await page.keyboard.press('i');
  await expect(page.locator('footer .hint')).toHaveText(/Select a part first/);
  await select(page, 'B1');
  await page.keyboard.press('i');
  await expect(dock(page)).toHaveAccessibleName('Inside B1');
  await expect(dock(page)).toContainText('one of its 6 cells');
  await page.keyboard.press('i');
  await expect(dock(page)).toHaveCount(0);
  await page.keyboard.press('i');
  await dock(page).getByRole('button', { name: 'Close the close-up' }).focus();
  await page.keyboard.press('Escape');
  await expect(dock(page)).toHaveCount(0);

  // Typing an i in a field is just an i.
  await page.getByRole('textbox', { name: 'Label' }).fill('');
  await page.getByRole('textbox', { name: 'Label' }).pressSequentially('light');
  await expect(dock(page)).toHaveCount(0);

  // And when the part goes, so does its inside.
  await select(page, 'R1');
  await page.keyboard.press('i');
  await expect(dock(page)).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(dock(page)).toHaveCount(0);
});

test('a big oscilloscope and a close-up take turns', async ({ page }) => {
  const b = new CircuitBuilder('Turns');
  const g = b.part('generator', 0, 0, { hz: 50, vpp: 5 });
  b.part('scope', 20, 0);
  const r = b.part('resistor', 40, 0, { ohms: 1000 });
  b.connect(g, '+', r, 'a').connect(r, 'b', g, '-');
  await page.goto(`./#/sandbox?build=${encodeCircuit(b.circuit)}`);
  await select(page, 'R1');
  await page.keyboard.press('i');
  await expect(dock(page)).toBeVisible();
  await select(page, 'OSC1');
  await expect(dock(page)).toHaveAccessibleName('Inside R1');
  await page.getByRole('button', { name: 'Big screen' }).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Put away' }).first()).toBeVisible();
  await select(page, 'R1');
  await look(page).click();
  await expect(dock(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Put away' })).toHaveCount(0);
});

test('on a phone it opens from the inspector, which then gets out of the way', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto('./#/sandbox?new=first');
    await page.reload();
    await expect(bench(page)).toBeVisible();
    await page.getByRole('button', { name: 'Inspector' }).click();
    await select(page, 'LED1');
    await look(page).click();
    await expect(look(page)).toHaveCount(0);
    const box = (await dock(page).boundingBox())!;
    const pic = (await dock(page).locator('canvas').first().boundingBox())!;
    expect(pic.x).toBeGreaterThanOrEqual(box.x);
    expect(pic.x + pic.width).toBeLessThanOrEqual(box.x + box.width);
    expect(pic.width).toBeGreaterThan(0.45 * width);
    // There is still something left of the bench above it.
    expect(box.y).toBeGreaterThan(200);
  }
});
