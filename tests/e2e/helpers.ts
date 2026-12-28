import { expect, type Page } from '@playwright/test';
import { holesOf, type Circuit } from '../../src/engine';

/** Visit the parts of a (small) circuit with ] until this one is in the inspector. */
export async function visit(page: Page, name: string): Promise<void> {
  await page.getByRole('application', { name: /Workbench/ }).focus();
  const label = page.getByRole('textbox', { name: 'Label' });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(']');
    if ((await label.count()) && (await label.inputValue()) === name) break;
  }
  await expect(label).toHaveValue(name);
}

/** What the status line at the bottom says about whatever the pointer is on. */
export const hint = (page: Page) => page.locator('footer .hint');

/**
 * Where the holes of the breadboard are on the screen. The pointer feels its way until the status
 * line names a hole, and then finds the edges of that hole; the zoom gives the rest.
 */
export async function holes(page: Page, circuit: Circuit): Promise<(name: string) => [number, number]> {
  const board = circuit.parts.find((p) => p.type === 'breadboard')!;
  const list = holesOf(board);
  const place = (name: string) => list.find((h) => h.name === name)!;
  const box = (await page.getByRole('application', { name: /Workbench/ }).boundingBox())!;
  const at = async (x: number, y: number): Promise<string | undefined> => {
    await page.mouse.move(x, y);
    return /hole ([a-j]\d+)/.exec(await hint(page).innerText())?.[1];
  };
  let [x, y] = [0, 0];
  let name: string | undefined;
  for (let k = 0; k < 400 && !name; k++) {
    // (Steps that don't go well with the distance between holes, so that they soon meet one.)
    x = Math.round(box.x + box.width * (0.35 + 0.3 * ((k * 0.618) % 1)));
    y = Math.round(box.y + box.height * (0.35 + 0.3 * ((k * 0.414) % 1)));
    name = await at(x, y);
  }
  expect(name, 'a hole under the pointer').toBeTruthy();
  const cell =
    (24 *
      parseInt(
        await page
          .locator('header')
          .getByText(/^\d+%$/)
          .innerText(),
      )) /
    100;
  let [left, up] = [x, y];
  while ((await at(left - 1, y)) === name) left--;
  while ((await at(x, up - 1)) === name) up--;
  const from = place(name!);
  return (to) => {
    const hole = place(to);
    return [left + (hole.x - from.x + 0.5) * cell, up + (hole.y - from.y + 0.5) * cell];
  };
}
