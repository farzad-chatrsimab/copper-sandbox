import { expect, test, type Page } from '@playwright/test';
import { CircuitBuilder } from '../../src/engine';
import { encodeCircuit } from '../../src/ui/state/share';

const bench = (page: Page) => page.getByRole('application', { name: /Workbench/ });
const schematic = (page: Page) => page.getByRole('application', { name: /Schematic/ });
const views = (page: Page) => page.getByRole('toolbar', { name: 'Ways to look at the circuit' });
const hint = (page: Page) => page.locator('footer .hint');

/** Move the pointer over a drawing until the status line says it is on something. */
async function find(page: Page, view: ReturnType<typeof bench>, what: RegExp): Promise<void> {
  const box = (await view.boundingBox())!;
  for (let y = 0.1; y < 0.95; y += 0.06)
    for (let x = 0.1; x < 0.95; x += 0.05) {
      await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
      if (what.test(await hint(page).innerText())) return;
    }
  throw new Error(`Nothing in the drawing says ${what}`);
}

test('the schematic says the same as the bench, and shares its selection', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await expect(bench(page)).toBeVisible();
  await page.keyboard.press('2');
  await expect(schematic(page)).toBeVisible();
  await expect(bench(page)).toHaveCount(0);
  await expect(schematic(page)).toHaveAccessibleDescription(/R1 \(leg 2\), LED1 \(anode/i);

  // ] visits its parts, from top to bottom and from left to right.
  await schematic(page).focus();
  const label = page.getByRole('textbox', { name: 'Label' });
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press(']');
    seen.push(await label.inputValue());
  }
  expect(seen.sort()).toEqual(['B1', 'LED1', 'R1']);

  // A line stands for the wires that join the same things.
  await find(page, schematic(page), /^Joined here: .*B1/);
  await page.mouse.down();
  await page.mouse.up();
  await expect(hint(page)).toHaveText(/wires? on the bench/);

  await page.keyboard.press('1');
  await expect(bench(page)).toBeVisible();
  await expect(schematic(page)).toHaveCount(0);
});

test('bench and schematic side by side, and it stays that way', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await views(page).getByRole('button', { name: 'Schematic' }).click();
  await views(page).getByRole('button', { name: 'Keep the bench beside it' }).click();
  await expect(bench(page)).toBeVisible();
  await expect(schematic(page)).toBeVisible();
  await page.reload();
  await expect(bench(page)).toBeVisible();
  await page.keyboard.press('2');
  await expect(schematic(page)).toBeVisible();
  await expect(bench(page)).toBeVisible();
});

test('buttons and switches work in the schematic too', async ({ page }) => {
  const b = new CircuitBuilder('Hands on');
  const v = b.part('battery', 0, 0, { kind: '9v' });
  const push = b.part('button', 10, 0);
  const r = b.part('resistor', 20, 0, { ohms: 470 });
  const led = b.part('led', 30, 0);
  b.connect(v, '+', push, 'a1').connect(push, 'b1', r, 'a');
  b.connect(r, 'b', led, 'a').connect(led, 'k', v, '-');
  await page.goto(`./#/sandbox?build=${encodeCircuit(b.circuit)}`);
  await page.getByRole('button', { name: 'Power on' }).click();
  await page.keyboard.press('2');
  await find(page, schematic(page), /^SW1/);
  await page.mouse.down();
  await expect(hint(page)).toHaveText('Holding SW1 down.');
  await find(page, schematic(page), /Holding/);
  await page.mouse.up();
  await expect(hint(page)).toHaveText(/Let go of SW1/);
});

test('an empty bench has an empty schematic that says what to do', async ({ page }) => {
  await page.goto('./#/sandbox?new=empty');
  // (A new bench starts with a breadboard and a battery.)
  await bench(page).focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.keyboard.press('2');
  await expect(page.getByText('Nothing to draw yet', { exact: true })).toBeVisible();
});

const charges = (page: Page) => page.getByRole('application', { name: /Charges/ });

test('the charges view says what is high and what is low, and explains the parts', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await expect(bench(page)).toBeVisible();
  await page.keyboard.press('3');
  await expect(charges(page)).toBeVisible();
  await expect(charges(page)).toHaveAccessibleDescription(/power is off/);
  await page.getByText('The power is off', { exact: true }).locator('..').getByRole('button').click();
  await expect(page.getByText('Height is voltage.')).toBeVisible();
  // From the highest to the lowest.
  await expect(charges(page)).toHaveAccessibleDescription(/^8\.\d+ V: .*1\.\d+ V: .*0 V: /);
  await find(page, charges(page), /bump their way down/);
  await find(page, charges(page), /It lifts/);
  await find(page, charges(page), /comes out as light/);
});

test('for electrons the charges view is upside down', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('copper-sandbox:settings:v1', JSON.stringify({ flow: 'electron' })),
  );
  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: 'Power on' }).click();
  await page.keyboard.press('3');
  await expect(page.getByText('Lower is a higher voltage.')).toBeVisible();
});

test('a push button works in the charges view', async ({ page }) => {
  const b = new CircuitBuilder('Hands on');
  const v = b.part('battery', 0, 0, { kind: '9v' });
  const push = b.part('button', 10, 0);
  const r = b.part('resistor', 20, 0, { ohms: 470 });
  b.connect(v, '+', push, 'a1').connect(push, 'b1', r, 'a').connect(r, 'b', v, '-');
  await page.goto(`./#/sandbox?build=${encodeCircuit(b.circuit)}`);
  await page.getByRole('button', { name: 'Power on' }).click();
  await page.keyboard.press('3');
  await find(page, charges(page), /^SW1.*The bridge is up/);
  await page.mouse.down();
  await expect(hint(page)).toHaveText('Holding SW1 down.');
  await expect(charges(page)).toHaveAccessibleDescription(/8\.\d+ V: .*SW1.*8\.\d+ V: .*SW1/);
  await page.mouse.up();
});
