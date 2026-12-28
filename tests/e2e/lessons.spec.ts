import { expect, test, type Page } from '@playwright/test';

const card = (page: Page) => page.getByRole('region', { name: 'Things to try' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const toastWith = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });

/** Make a change worth keeping: another part on the bench. */
async function addNote(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add a note' }).click();
  await expect(page.getByRole('button', { name: /^Undo Add/i })).toBeEnabled();
}

test('a ready-made circuit comes with things to try, and with what is behind it', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Space');
  await page.getByRole('link', { name: /Starter scenarios/ }).click();
  await page.getByRole('link', { name: 'Sensing', exact: true }).click();
  await expect(page).toHaveURL(/#\/scenarios\/sensing$/);
  await page.getByRole('link', { name: /^A thermometer/ }).click();
  await expect(title(page)).toHaveText('A thermometer');
  await expect(page).toHaveURL(/#\/sandbox$/);
  await expect(card(page).getByRole('listitem').first()).toContainText('Switch on. The meter says 0.71 V.');
  await card(page).getByText('What is going on').click();
  await expect(card(page)).toContainText('10 mV for each degree');

  // It does what the card says.
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();

  // Put away, it leaves a button behind, also after a reload.
  await card(page).getByRole('button', { name: 'Hide the things to try' }).click();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Things to try', exact: true }).click();
  await expect(card(page)).toBeVisible();
  await expect(page.getByText('Autosaved')).toBeVisible({ timeout: 5000 });
  await page.reload();
  await expect(card(page)).toContainText('A thermometer');
  await card(page).getByRole('button', { name: 'Hide the things to try' }).click();
  await page.getByRole('button', { name: 'Done with the things to try' }).click();
  await expect(page.getByRole('button', { name: 'Things to try', exact: true })).toHaveCount(0);
  await expect(title(page)).toHaveText('A thermometer');
});

test('a bench somebody worked on is never lost when another circuit comes', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await expect(title(page)).toHaveText('First light');
  // Nothing was changed, so there is nothing to keep.
  await page.goto('./#/sandbox?scenario=blinks');
  await expect(title(page)).toHaveText('Blinking by itself');
  await expect(toastWith(page, 'put aside')).toHaveCount(0);

  // Now something was.
  await addNote(page);
  await card(page).getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByText('8 parts · 12 wires · 0 notes')).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(page.getByText('8 parts · 12 wires · 1 note')).toBeVisible();
  await expect(card(page)).toContainText('Blinking by itself');

  // Also when the page was closed in between, and with a link from elsewhere.
  await expect(page.getByText('Autosaved')).toBeVisible({ timeout: 5000 });
  await page.goto('about:blank');
  await page.goto('./#/sandbox?new=empty');
  await expect(title(page)).toHaveText('My circuit');
  await expect(toastWith(page, 'Your bench “Blinking by itself” was put aside.')).toBeVisible();
  await page.getByRole('button', { name: 'My circuits', exact: true }).click();
  await page.getByRole('button', { name: /^Blinking by itself/ }).click();
  await expect(page.getByText('8 parts · 12 wires · 1 note')).toBeVisible();
  // It is on the bench again, so it isn't put aside any more.
  await page.getByRole('button', { name: 'My circuits', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Put aside' })).toHaveCount(0);
});

test('the start menu leads back to the bench', async ({ page }) => {
  await page.goto('./#/menu');
  const menu = page.getByRole('navigation', { name: 'Start menu' });
  await expect(menu.getByRole('link').first()).toContainText('First circuit');
  await page.goto('./#/sandbox?scenario=organ');
  await expect(title(page)).toHaveText('A tiny organ');
  await expect(page.getByText('Autosaved')).toBeVisible({ timeout: 5000 });
  await page.goto('./#/menu');
  await expect(menu.getByRole('link').first()).toContainText('Back to your bench: A tiny organ');
  await page.reload();
  await page.keyboard.press('Space');
  await expect(menu.getByRole('link').first()).toBeFocused();
  await expect(menu.getByRole('link').first()).toContainText('Back to your bench: A tiny organ');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('A tiny organ');
  await expect(card(page)).toBeVisible();
});

test('a link to a circuit that does not exist leaves the bench alone', async ({ page }) => {
  await page.goto('./#/sandbox?scenario=nonsense');
  await expect(toastWith(page, 'no ready-made circuit of that name')).toBeVisible();
  await expect(title(page)).toHaveText('First light');
});

test('on a phone the card leaves room for the bench', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('./#/sandbox?scenario=stairs');
    await page.reload();
    await expect(card(page)).toBeVisible();
    const box = (await card(page).boundingBox())!;
    const bench = (await page.getByRole('application', { name: /Workbench/ }).boundingBox())!;
    expect(box.width).toBe(width);
    expect(box.y + box.height).toBeLessThanOrEqual(bench.y + 1);
    expect(bench.height).toBeGreaterThan(260);
    // Its last button can be scrolled to and used.
    await card(page).getByRole('link', { name: 'More circuits' }).click();
    await expect(title(page)).toHaveText('Starter scenarios');
  }
});
