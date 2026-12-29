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
 * line names a hole, and then finds the middle of that hole; the zoom gives the rest.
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
  /** How far it goes on being that hole in one direction (pixels). */
  const reach = async (dx: number, dy: number): Promise<number> => {
    let n = 0;
    while (n < 60 && (await at(x + dx * (n + 1), y + dy * (n + 1))) === name) n++;
    return n;
  };
  // A hole is round when the picture is small: first the middle from side to side, then down there.
  x = Math.round(x + ((await reach(1, 0)) - (await reach(-1, 0))) / 2);
  y = Math.round(y + ((await reach(0, 1)) - (await reach(0, -1))) / 2);
  const from = place(name!);
  return (to) => {
    const hole = place(to);
    return [x + (hole.x - from.x) * cell, y + (hole.y - from.y) * cell];
  };
}
