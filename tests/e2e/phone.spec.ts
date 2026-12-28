import { expect, test, type Locator, type Page } from '@playwright/test';

/** The app on a phone: little room, and fingers instead of a mouse. */
test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
test.setTimeout(20_000);

const SIDEWAYS = { width: 844, height: 390 };

const view = (page: Page, name: RegExp) => page.getByRole('application', { name });
const tall = async (what: Locator) => (await what.boundingBox())?.height ?? 0;

type Spot = [number, number];

/** Put fingers down, move them, and take them away again. */
async function fingers(page: Page, from: Spot[], to: Spot[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: Spot[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', from);
  for (let k = 1; k <= 10; k++)
    await touch(
      'touchMove',
      from.map(([x, y], i) => [x + ((to[i]![0] - x) * k) / 10, y + ((to[i]![1] - y) * k) / 10]),
    );
  await touch('touchEnd', []);
  await cdp.detach();
}

/** Open the inspector, and go through the parts until this button is there. */
async function partWith(page: Page, button: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Inspector' }).tap();
  await view(page, /Workbench/).focus();
  const wanted = page.getByRole('button', { name: button });
  for (let i = 0; i < 12 && !(await wanted.count()); i++) await page.keyboard.press(']');
  return wanted;
}

test('a lesson and a close-up take turns, and the view keeps its room', async ({ page }) => {
  await page.goto('./#/sandbox?scenario=one-transistor');
  const lesson = page.getByRole('region', { name: 'Things to try' });
  const closeUp = page.getByRole('region', { name: /^Inside/ });
  const bench = view(page, /Workbench/);
  await expect(lesson).toBeVisible();
  await page.getByRole('button', { name: "What's happening?" }).tap();
  await page.getByRole('button', { name: 'Power on' }).tap();
  expect(await tall(bench)).toBeGreaterThan(170);

  await (await partWith(page, 'Look inside')).tap();
  await expect(closeUp).toBeVisible();
  await expect(lesson).toHaveCount(0);
  expect(await tall(bench)).toBeGreaterThan(170);
  await expect(page.getByText('The wiring looks complete.')).toBeInViewport({ ratio: 1 });

  await page.getByRole('button', { name: 'Things to try', exact: true }).tap();
  await expect(lesson).toBeVisible();
  await expect(closeUp).toHaveCount(0);
  expect(await tall(bench)).toBeGreaterThan(170);
});

test('a close-up shows its picture and its words, however small the window', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await (await partWith(page, 'Look inside')).tap();
  const closeUp = page.getByRole('region', { name: /^Inside/ });
  await expect(closeUp).toBeVisible();
  for (const [width, height] of [
    [390, 780],
    [360, 640],
    [320, 568],
    [520, 560],
    [480, 400],
    [700, 520],
    [640, 360],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(async () => {
      const box = (await closeUp.boundingBox())!;
      for (const what of [
        closeUp.getByRole('img').first().locator('canvas'),
        closeUp.getByRole('button', { name: 'Close the close-up' }),
      ]) {
        const { x, y, width: w, height: h } = (await what.boundingBox())!;
        const at = `${width} × ${height}`;
        expect(x, at).toBeGreaterThanOrEqual(box.x);
        expect(y, at).toBeGreaterThanOrEqual(box.y);
        expect(x + w, at).toBeLessThanOrEqual(box.x + box.width);
        expect(y + h, at).toBeLessThanOrEqual(box.y + box.height);
      }
      expect(await tall(closeUp.getByRole('group'))).toBeGreaterThan(40);
    }).toPass({ timeout: 3000 });
  }
});

test('on its side, the lesson goes beside the bench and a close-up covers it', async ({ page }) => {
  await page.setViewportSize(SIDEWAYS);
  await page.goto('./#/sandbox?scenario=one-transistor');
  const lesson = page.getByRole('region', { name: 'Things to try' });
  const bench = view(page, /Workbench/);
  await expect(lesson).toBeVisible();
  await page.getByRole('button', { name: 'Power on' }).tap();
  expect(await tall(bench)).toBeGreaterThan(190);
  const [a, b] = [(await lesson.boundingBox())!, (await bench.boundingBox())!];
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);

  await bench.focus();
  const closeUp = page.getByRole('region', { name: /^Inside/ });
  for (let i = 0; i < 12 && !(await closeUp.count()); i++) {
    await page.keyboard.press(']');
    await page.keyboard.press('i');
  }
  // (The run bar is still growing a timeline at this moment.)
  await expect(async () => expect(await closeUp.boundingBox()).toEqual(await bench.boundingBox())).toPass();
  await page.getByRole('button', { name: 'Close the close-up' }).tap();
  await expect(closeUp).toHaveCount(0);
});

test('fingers move, enlarge and pick things in the other views', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: 'Schematic' }).tap();
  const drawing = view(page, /Schematic/);
  const box = (await drawing.boundingBox())!;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];

  /** Where the drawing begins and ends (in CSS pixels). */
  const extent = () =>
    drawing.evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const { width, height } = canvas;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
      let [left, right, top, bottom] = [width, 0, height, 0];
      for (let y = 0; y < height; y += 2)
        for (let x = 0; x < width; x++) {
          const at = (y * width + x) * 4;
          // (Symbols are drawn in the brightest colour there is.)
          if (data[at]! < 230 || data[at + 1]! < 220) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      const scale = canvas.clientWidth / width;
      return {
        left: left * scale,
        right: right * scale,
        middle: ((top + bottom) / 2) * scale,
      };
    });

  const before = await extent();
  expect(before.right).toBeGreaterThan(before.left);
  await fingers(page, [[cx, box.y + box.height - 30]], [[cx + 40, box.y + box.height - 60]]);
  const moved = await extent();
  expect(moved.left - before.left).toBeGreaterThan(30);
  expect(moved.left - before.left).toBeLessThan(45);

  // Two fingers closing in make everything smaller. (Making it bigger would push it out of the window.)
  await fingers(
    page,
    [
      [cx - 120, cy],
      [cx + 120, cy],
    ],
    [
      [cx - 60, cy],
      [cx + 60, cy],
    ],
  );
  const pinched = await extent();
  const ratio = (pinched.right - pinched.left) / (moved.right - moved.left);
  expect(ratio).toBeGreaterThan(0.35);
  expect(ratio).toBeLessThan(0.7);

  // A tap picks what is under the finger: the battery is on the far left, about halfway down.
  const inspector = page.getByRole('button', { name: 'Inspector' });
  const label = page.getByRole('textbox', { name: 'Label' });
  let picked = '';
  for (let k = 0; k < 14 && !picked; k++) {
    const off = Math.ceil(k / 2) * (k % 2 ? 6 : -6);
    await page.touchscreen.tap(box.x + pinched.left + 6, box.y + pinched.middle + off);
    await inspector.tap();
    if (await label.count()) picked = await label.inputValue();
    await inspector.tap();
  }
  expect(picked).toBe('B1');
});

test('the big screen of an oscilloscope is big on a phone, too', async ({ page }) => {
  await page.goto('./#/sandbox?scenario=waves-to-steady');
  await page.getByRole('button', { name: 'Power on' }).tap();
  await (await partWith(page, 'Big screen')).tap();
  const dock = page.getByRole('region', { name: /big screen/ });
  const screen = dock.getByRole('img', { name: /Screen of the oscilloscope/ });
  expect((await screen.boundingBox())!.width).toBeGreaterThan(220);
  await page.setViewportSize(SIDEWAYS);
  await expect.poll(async () => (await screen.boundingBox())!.width).toBeGreaterThan(220);
  await expect(dock.getByRole('button', { name: 'Put away' })).toBeInViewport({ ratio: 1 });
});

test('everything that can be tapped has a name, even where only an icon is left of it', async ({ page }) => {
  for (const hash of [
    '',
    'sandbox?challenge=light-up',
    'scenarios',
    'challenges',
    'discoveries',
    'guide/led',
    'settings',
  ]) {
    await page.goto('about:blank');
    await page.goto(`./#/${hash}`);
    if (!hash) await page.keyboard.press('Space');
    if (hash.startsWith('sandbox')) await page.getByRole('button', { name: 'Inspector' }).tap();
    await expect(page.getByRole('heading').first()).toBeVisible();
    for (const role of ['button', 'link', 'textbox', 'combobox', 'slider'] as const)
      for (const one of await page.getByRole(role).all()) await expect(one).toHaveAccessibleName(/\S/);
  }
});

test('the side panels step aside when a tablet is turned, and come back', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('./#/sandbox?new=first');
  const drawer = page.getByRole('searchbox', { name: 'Find a part' });
  const notes = page.getByText('How the bench works');
  await expect(drawer).toBeVisible();
  await expect(notes).toBeVisible();
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(drawer).toHaveCount(0);
  await expect(notes).toHaveCount(0);
  await page.getByRole('button', { name: 'Power on' }).tap();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(drawer).toBeVisible();
  await expect(notes).toBeVisible();
});

for (const width of [898, 899, 900, 901])
  test(`nothing covers the power button in a window ${width} pixels wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('./#/sandbox?new=first');
    await page.getByRole('button', { name: 'Power on' }).tap({ timeout: 4000 });
    await expect(page.getByRole('button', { name: 'Power off' })).toBeVisible();
  });
