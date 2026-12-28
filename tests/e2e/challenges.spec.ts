import { expect, test, type Page } from '@playwright/test';
import { findChallenge } from '../../src/content/challenges';
import { holes } from './helpers';

const card = (page: Page) => page.getByRole('region', { name: 'Challenge' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const result = (page: Page) => card(page).getByRole('status');
const tryOut = (page: Page) => card(page).getByRole('button', { name: 'Does it work?' }).click();

test('solving the first puzzle with the mouse', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Space');
  await page.getByRole('link', { name: /Challenges.*22 puzzles/ }).click();
  await expect(title(page)).toHaveText('Challenges');
  await page.getByRole('link', { name: /^Let there be light/ }).click();
  await expect(card(page)).toContainText('Make LIGHT shine');
  await tryOut(page);
  await expect(result(page)).toContainText('No current gets through LIGHT.');

  const at = await holes(page, findChallenge('light')!.bench(false));
  const drag = async (a: string, b: string) => {
    await page.mouse.move(...at(a));
    await page.mouse.down();
    await page.mouse.move(...at(b), { steps: 4 });
    await page.mouse.up();
  };
  await page.getByRole('button', { name: /^Resistor:/ }).click();
  await page.mouse.move(...at('b12'));
  await page.mouse.down();
  await page.mouse.up();
  await drag('a10', 'top+8');
  await drag('a15', 'top-12');
  await expect(result(page)).toContainText('You have changed something since.');
  await tryOut(page);
  await expect(result(page)).toContainText(
    /3\d\.\d\smA go through LIGHT\. Between 5 and 20\smA would be right/,
  );

  // A resistor fresh from the drawer has 220 Ω, which is too little.
  await page.mouse.click(...at('b12'));
  await page.getByRole('textbox', { name: 'Resistance' }).fill('470');
  await page.keyboard.press('Enter');
  await tryOut(page);
  await expect(result(page).getByRole('heading', { name: 'Solved!' })).toBeVisible();
  await expect(result(page)).toContainText('It took you 1 part. My way takes 1 part.');

  // It is remembered, here and in the menu.
  await expect(page.getByText('Autosaved')).toBeVisible({ timeout: 5000 });
  await page.reload();
  await expect(card(page)).toContainText('Solved with 1 part');
  await card(page).getByRole('link', { name: 'More challenges' }).click();
  await expect(page.getByRole('link', { name: /^Let there be light.*Solved with 1 part/ })).toBeVisible();
  await expect(page.getByText('You have solved 1 of 22.')).toBeVisible();
  await page.goto('./#/menu');
  await expect(page.getByRole('link', { name: /Challenges.*1 of 22 puzzles solved/ })).toBeVisible();
});

test('hints come one at a time, and the last one builds it', async ({ page }) => {
  await page.goto('./#/sandbox?challenge=xor');
  await expect(title(page)).toHaveText('Build an XOR');
  const row = (k: number) => card(page).getByRole('row').nth(k);
  await expect(row(2)).toHaveText(/no\s*yes\s*shines/);
  await tryOut(page);
  await expect(row(1).getByRole('img', { name: 'right' })).toBeVisible();
  await expect(row(2).getByRole('img', { name: 'wrong' })).toBeVisible();
  await expect(result(page)).toContainText('2 of 4 lines are right.');

  await card(page).getByRole('button', { name: 'Give me a hint' }).click();
  await expect(card(page)).toContainText('It is an OR with one exception.');
  await expect(card(page)).not.toContainText('Two transistors in a row');
  await card(page).getByRole('button', { name: 'Another hint' }).click();
  await card(page).getByRole('button', { name: 'Another hint' }).click();
  await card(page).getByRole('button', { name: 'Show me one way' }).click();
  await expect(page.getByText('13 parts · 16 wires · 0 notes')).toBeVisible();
  await tryOut(page);
  await expect(result(page)).toContainText('Solved!');
  await expect(result(page)).toContainText('That was my way.');
  await expect(row(2).getByRole('img', { name: 'right' })).toBeVisible();

  // Looking it up doesn't count.
  await card(page)
    .getByRole('link', { name: /^Next: Something to remember/ })
    .click();
  await expect(title(page)).toHaveText('Something to remember');
  await expect(card(page)).not.toContainText('Solved!');
  await page.goto('./#/challenges/yes-and-no');
  await expect(page.getByRole('link', { name: /^Build an XOR/ })).not.toContainText('Solved');
});

test('a challenge can be put away, and the bench stays', async ({ page }) => {
  await page.goto('./#/sandbox?challenge=half');
  await card(page).getByRole('button', { name: 'Hide the challenge' }).click();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'The challenge', exact: true }).click();
  await expect(card(page)).toBeVisible();
  await page.goto('./#/sandbox?challenge=nonsense');
  await expect(
    page.getByRole('status').filter({ hasText: 'There is no challenge of that name' }),
  ).toBeVisible();
  await expect(title(page)).toHaveText('Half of it');
});

test('on a phone there is room for the puzzle and for the bench', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('./#/sandbox?challenge=adder');
    await page.reload();
    await expect(card(page)).toBeVisible();
    const box = (await card(page).boundingBox())!;
    const bench = (await page.getByRole('application', { name: /Workbench/ }).boundingBox())!;
    expect(box.width).toBe(width);
    expect(box.y + box.height).toBeLessThanOrEqual(bench.y + 1);
    expect(bench.height).toBeGreaterThan(260);
    // The button is always there, without scrolling.
    const button = (await card(page).getByRole('button', { name: 'Does it work?' }).boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(box.y + box.height);
    await tryOut(page);
    await expect(result(page)).toContainText('1 of 4 lines is right.');
  }
});
