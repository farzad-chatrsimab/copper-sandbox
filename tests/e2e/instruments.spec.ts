import { expect, test, type Page } from '@playwright/test';
import { CircuitBuilder } from '../../src/engine';
import { encodeCircuit } from '../../src/ui/state/share';
import { visit } from './helpers';

/** Open a circuit through a share link, and switch it on. */
async function run(page: Page, b: CircuitBuilder): Promise<void> {
  await page.goto(`./#/sandbox?build=${encodeCircuit(b.circuit)}`);
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
}

const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' });

test('a multimeter reads volts, blows its fuse on the wrong setting, and can be mended', async ({ page }) => {
  const b = new CircuitBuilder('Measuring');
  const bat = b.part('battery', 0, 0, { kind: '9v' });
  const r = b.part('resistor', 6, 0, { ohms: 1000, span: 4 });
  const dmm = b.part('meter', 20, 0, { dial: 'vdc' });
  b.connect(bat, '+', r, 'a').connect(r, 'b', bat, '-');
  b.connect(dmm, 'v', r, 'a').connect(dmm, 'com', r, 'b');
  await run(page, b);
  await visit(page, 'DMM1');
  const panel = inspector(page);
  await expect(panel).toContainText(/The red lead is 8\.98\d? V above the black one/);

  // Ohms with the power on mean nothing, and it says so.
  await panel.getByRole('radio', { name: /^Resistance/ }).click();
  await expect(panel).toContainText('Take the power off first');

  // Set to measure current it is as good as a wire: across a battery its fuse blows.
  await panel.getByRole('radio', { name: /^Milliamps/ }).click();
  await expect(page.getByRole('status').getByText('The fuse in DMM1 blew')).toBeVisible();
  await panel.getByRole('button', { name: 'Replace the fuse and turn DMM1 to volts' }).click();
  await expect(panel).toContainText(/The red lead is 8\.98\d? V above the black one/);
  await expect(page.getByText('The wiring looks complete.')).toBeVisible();
});

test('an oscilloscope finds a signal by itself and shows it on a big screen', async ({ page }) => {
  const b = new CircuitBuilder('Watching');
  const fg = b.part('generator', 0, 0, { wave: 'sine', hz: 1000, vpp: 6 });
  const osc = b.part('scope', 20, 0, { time: 0.1, volts1: 10 });
  b.connect(fg, '+', osc, '1').connect(fg, '-', osc, 'gnd');
  await run(page, b);
  await visit(page, 'OSC1');
  const panel = inspector(page);
  await expect(panel).toContainText('100 ms a square');
  await panel.getByRole('button', { name: 'Auto', exact: true }).click();
  // 2.5 times round (2.5 ms) in 12 squares: 0.2 ms each is not enough, 0.5 ms is.
  await expect(panel).toContainText('500 µs a square');
  await expect(panel).toContainText(/Bottom to top\s*(5\.99|6) V/);
  await expect(panel).toContainText('1 ms (1 kHz)');

  await panel.getByRole('button', { name: 'Big screen' }).click();
  const dock = page.getByRole('region', { name: /big screen/i });
  await expect(dock).toContainText(/(5\.99|6) V from bottom to top, 1 kHz/);
  // It stays when something else is selected.
  await visit(page, 'FG1');
  await expect(dock).toBeVisible();
  await dock.getByRole('button', { name: 'Put away' }).click();
  await expect(dock).toHaveCount(0);
});
