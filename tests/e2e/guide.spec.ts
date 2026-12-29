import { expect, test, type Page } from '@playwright/test';
import { CircuitBuilder } from '../../src/engine';
import { encodeCircuit } from '../../src/ui/state/share';
import { visit } from './helpers';

const heading = (page: Page) => page.getByRole('article').getByRole('heading', { level: 2 }).first();
const reader = (page: Page) => page.getByRole('dialog', { name: 'Field Guide' });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search the guide' });

test('looking something up in the Field Guide', async ({ page }) => {
  await page.goto('./#/menu');
  await page.getByRole('link', { name: /Field Guide/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Field Guide');
  await expect(page.getByRole('navigation', { name: 'Where to begin' }).getByRole('link')).toHaveCount(6);

  await search(page).fill('5');
  await search(page).fill('555');
  await expect(page.getByRole('status').filter({ hasText: /pages?$/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/guide\/timer$/);
  await expect(heading(page)).toHaveText('555 timer');
  await expect(heading(page)).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Think of it like this' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Under the hood' })).toBeVisible();

  // On to another page by a link in the text, and back.
  await page.goto('./#/guide/led');
  await page.getByRole('article').getByRole('link', { name: 'resistor' }).first().click();
  await expect(heading(page)).toHaveText('Resistor');
  await page.goBack();
  await expect(heading(page)).toHaveText('LED');

  await page.goto('./#/guide/nonsense');
  await expect(page.getByText('There is no page called “nonsense”.')).toBeVisible();
});

test('the moving picture on a page is a circuit that runs', async ({ page }) => {
  await page.goto('./#/guide/ohms-law');
  const figure = page.getByRole('figure', { name: /Ohm's law/ });
  await expect(figure).toContainText(/9\sV ÷ 1\skΩ = 9\smA/);
  await figure.getByRole('slider', { name: 'Resistance' }).focus();
  await page.keyboard.press('End');
  await expect(figure).toContainText(/9\sV ÷ 10\skΩ = 900\sµA/);
  await figure.getByRole('button', { name: 'Pause' }).click();
  await expect(figure.getByRole('button', { name: 'Go on' })).toBeVisible();

  // What breaks can be had anew.
  await page.goto('./#/guide/bulb');
  const bulb = page.getByRole('figure', { name: /Light bulb/ });
  await bulb.getByRole('slider', { name: 'Voltage' }).focus();
  await page.keyboard.press('End');
  await expect(bulb).toContainText('The filament has burnt through.');
  await bulb.getByRole('button', { name: /Start again/ }).click();
  await expect(bulb).not.toContainText('The filament has burnt through.');
  await expect(bulb).toContainText(/6\sV/);

  // The two that are drawn in ways of their own.
  await page.goto('./#/guide/colour-code');
  await expect(page.getByRole('article')).toContainText(/47 × 10 = 470\sΩ/);
  await page.goto('./#/guide/schematics');
  await page.getByRole('article').getByRole('link', { name: 'Battery', exact: true }).first().click();
  await expect(heading(page)).toHaveText('Battery');
});

test('reading about a part without leaving the bench', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await visit(page, 'LED1');
  await page.getByRole('link', { name: 'Read about it' }).click();
  await expect(reader(page).getByRole('heading', { level: 2, name: 'LED', exact: true })).toBeVisible();
  // No way back yet: this is the first page.
  await expect(reader(page).getByRole('button', { name: 'Back' })).toHaveCount(0);
  await reader(page).getByRole('article').getByRole('link', { name: 'resistor' }).first().click();
  await expect(heading(page)).toHaveText('Resistor');
  // Keys are for the page, not for the bench below.
  await page.keyboard.press('Delete');
  await page.keyboard.press('p');
  await reader(page).getByRole('button', { name: 'Back' }).click();
  await expect(heading(page)).toHaveText('LED');
  await page.keyboard.press('Escape');
  await expect(reader(page)).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('LED1');
  await expect(page.getByRole('button', { name: 'Power on' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await expect(page).toHaveURL(/#\/sandbox/);
});

test('a problem leads to the page that explains it, and from there to a circuit', async ({ page }) => {
  // A battery straight across a switch that is closed.
  const b = new CircuitBuilder('Short');
  b.part('battery', 0, 0, { kind: '9v' }, { id: 'V' });
  b.part('switch', 8, 0, { on: true }, { id: 'S' });
  b.wire(b.leg('V', '+'), b.leg('S', 'a'));
  b.wire(b.leg('V', '-'), b.leg('S', 'b'), undefined, [
    [4, 3],
    [10, 3],
  ]);
  await page.goto(`./#/sandbox?build=${encodeCircuit(b.circuit)}`);
  await page.getByRole('button', { name: 'Power on' }).click();
  const problems = page.getByRole('region', { name: 'Problems', exact: true });
  await problems.getByRole('button', { name: /1 thing to check/ }).click();
  await problems.getByRole('link', { name: 'Short circuit' }).click();
  await expect(heading(page)).toHaveText('Short circuit');
  // The bench goes on running below. A ready-made circuit from here takes its place.
  await reader(page)
    .getByRole('link', { name: /The fuse goes first/ })
    .click();
  await expect(reader(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Things to try' })).toBeVisible();
  await page.getByRole('region', { name: 'Things to try' }).getByRole('link', { name: 'Fuse' }).click();
  await expect(heading(page)).toHaveText('Fuse');
  await reader(page).getByRole('link', { name: 'All pages' }).click();
  await expect(page).toHaveURL(/#\/guide$/);
  await expect(reader(page)).toHaveCount(0);
});

test('on a phone the reader fits the screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto('./#/guide/meter');
  await expect(heading(page)).toHaveText('Multimeter');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole('link', { name: 'All pages' }).click();
  await expect(search(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
