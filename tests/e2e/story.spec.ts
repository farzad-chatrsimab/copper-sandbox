import { expect, test, type Page } from '@playwright/test';
import { visit } from './helpers';

const strip = (page: Page) => page.getByRole('region', { name: "What's happening?" });
const messages = (page: Page) => page.getByRole('status');
const label = (page: Page) => page.getByRole('textbox', { name: 'Label' });

test('the narrator says in words what goes on, and shows the parts it talks about', async ({ page }) => {
  await page.goto('./#/sandbox?scenario=relay');
  await page.getByRole('button', { name: "What's happening?" }).click();
  await expect(strip(page)).toContainText('Switch the power on, and you can read here what is happening.');
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(strip(page)).toContainText(/LED1 lights up with 15\.1\smA\./);

  // A name leads to the part, and there the button can be pressed.
  await expect(strip(page)).toContainText('goes round: out of B1 at +', { timeout: 10_000 });
  await strip(page).getByRole('button', { name: 'K1' }).click();
  await expect(label(page)).toHaveValue('K1');
  await visit(page, 'SW1');
  await page.getByRole('button', { name: 'Hold to press' }).hover();
  await page.mouse.down();
  await expect(strip(page)).toContainText(
    /SW1 is pressed, and K1 pulls in with a click\. LED1 goes out, and LED2 lights up/,
  );
  await page.mouse.up();
  await expect(strip(page)).toContainText('SW1 is let go, and K1 lets go with a click.');

  // What was that again?
  await strip(page).getByRole('button', { name: 'Earlier lines' }).click();
  await expect(strip(page).getByText('SW1 is pressed, and K1 pulls in')).toBeVisible();
  await expect(strip(page).getByText('SW1 is let go, and K1 lets go').last()).toBeInViewport();

  // It stays that way after a reload, until the T key sends the narrator away. (That works anywhere.)
  await page.reload();
  await expect(strip(page)).toContainText('Switch the power on');
  await page.getByRole('button', { name: 'Power on' }).click();
  await page.keyboard.press('t');
  await expect(strip(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: "What's happening?" })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('the narrator goes on while time stands still', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: "What's happening?" }).click();
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(strip(page)).toContainText('LED1 lights up');
  await expect(page.getByText(/^[1-9](\.\d+)? s$/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(strip(page)).toContainText('goes round: out of B1 at +', { timeout: 10_000 });
  // Back to where nothing had happened yet.
  await page.getByRole('slider', { name: 'Timeline' }).focus();
  await page.keyboard.press('Home');
  await expect(strip(page)).toContainText('Time stands still.');
});

test('a discovery is told once, and can be read again on its page', async ({ page }) => {
  await page.goto('./#/discoveries');
  await expect(page.getByText('Make something shine.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'First light' })).toHaveCount(0);

  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(messages(page)).toContainText('First light');
  await expect(messages(page)).toContainText('a way round is all that a current needs');
  await messages(page).getByRole('link', { name: 'Read about it' }).click();
  await expect(page.getByRole('dialog')).toContainText('Circuit');
  await page.keyboard.press('Escape');
  await messages(page).getByRole('link', { name: '1 of 36 discoveries' }).click();

  await expect(page.getByText('You have found 1 of 36.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'First light' })).toBeVisible();
  await expect(page.getByText('Make something shine.')).toHaveCount(0);

  // The second time it's no news, not even after a reload.
  await page.reload();
  await page.getByRole('link', { name: 'Bench' }).click();
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(page.getByText(/^[1-9](\.\d+)? s$/)).toBeVisible();
  await expect(messages(page)).not.toContainText('First light');
  await page.getByRole('link', { name: 'Back to the start menu' }).click();
  await expect(page.getByRole('link', { name: /^Discoveries/ })).toContainText('1 of 36 found so far');
});

test('a view and a look inside are discoveries, too', async ({ page }) => {
  await page.goto('./#/sandbox?new=first');
  await visit(page, 'LED1');
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(messages(page)).toContainText('First light');
  await messages(page).getByRole('button', { name: 'Dismiss' }).click();
  await page.keyboard.press('i');
  await expect(messages(page)).toContainText('A look inside');
  await messages(page).getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('button', { name: 'Charges' }).click();
  await expect(messages(page)).toContainText('The wrong way round');
});

test('discoveries can be kept quiet, and forgotten', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByRole('checkbox', { name: 'Tell me when I discover something' }).uncheck();
  await page.goto('./#/sandbox?new=first');
  await page.getByRole('button', { name: 'Power on' }).click();
  await expect(page.getByText(/^[1-9](\.\d+)? s$/)).toBeVisible();
  await expect(messages(page)).not.toContainText('First light');

  await page.goto('./#/settings');
  await expect(page.getByText('1 discovery so far')).toBeVisible();
  await page.getByRole('button', { name: 'Forget it, and start again' }).click();
  await expect(page.getByText('All discoveries are forgotten.')).toBeVisible();
  await page.getByRole('button', { name: 'Bring them back' }).click();
  await expect(page.getByText('1 discovery so far')).toBeVisible();
  await page.getByRole('button', { name: 'Forget it, and start again' }).click();
  await page.goto('./#/discoveries');
  await expect(page.getByText('Make something shine.')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });

  test('a discovery is only a title until somebody wants to know', async ({ page }) => {
    await page.goto('./#/sandbox?new=first');
    await page.getByRole('button', { name: 'Power on' }).click();
    const title = messages(page).getByRole('button', { name: 'First light' });
    await expect(title).toBeVisible();
    await expect(messages(page)).not.toContainText('a way round');
    await title.click();
    await expect(messages(page)).toContainText('a way round is all that a current needs');
  });
});
