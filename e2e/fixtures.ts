import { test as base, expect, type Page } from '@playwright/test';

/** Every test starts with a fresh browser context (= empty IndexedDB) and auto-accepts confirm() dialogs. */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    page.on('dialog', (d) => d.accept());
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await use(page);
  },
});
export { expect };

export async function go(page: Page, tab: 'Today' | 'Food' | 'Workouts' | 'History' | 'Progress' | 'Settings') {
  await page.getByRole('navigation').getByRole('link', { name: tab }).click();
}

export async function loadDemoData(page: Page) {
  await go(page, 'Settings');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(page.getByText('Demo data loaded')).toBeVisible();
}

/** Skip the rest timer if it's showing (it overlays the bottom of the screen). */
export async function skipRest(page: Page) {
  const skip = page.getByRole('button', { name: /^(Skip|Done)$/ });
  if (await skip.isVisible()) await skip.click();
}
