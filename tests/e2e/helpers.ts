import { expect, type Page } from '@playwright/test';

/** Visit the parts of the first circuit with ] until this one is in the inspector. */
export async function visit(page: Page, name: string): Promise<void> {
  await page.getByRole('application', { name: /Workbench/ }).focus();
  const label = page.getByRole('textbox', { name: 'Label' });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(']');
    if ((await label.count()) && (await label.inputValue()) === name) break;
  }
  await expect(label).toHaveValue(name);
}
