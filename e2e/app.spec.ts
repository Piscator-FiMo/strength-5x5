import { test, expect, go, loadDemoData } from './fixtures';

const ROUTES = ['#/', '#/workouts', '#/history', '#/analytics?tab=overview', '#/analytics?tab=lifts', '#/analytics?tab=records', '#/analytics?tab=body', '#/analytics?tab=fatigue', '#/settings'];

test('no page scrolls horizontally at phone width', async ({ app: page }) => {
  await loadDemoData(page);
  for (const r of ROUTES) {
    await page.goto(`./${r}`);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${r}`).toBeLessThanOrEqual(0);
  }
});

test('create a workout template and add it to the rotation', async ({ app: page }) => {
  await go(page, 'Workouts');
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page).toHaveURL(/#\/workouts\/.+/);
  await page.getByRole('textbox').first().fill('Heavy Day');
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByRole('button', { name: '3×5' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('link', { name: /Heavy Day.*Squat 3×5/ })).toBeVisible();
  await page.getByRole('button', { name: '+ Heavy Day' }).click();
  await go(page, 'Today');
  await expect(page.getByRole('button', { name: 'Heavy Day' })).toBeVisible();
});

test('exercise settings change the starting weight', async ({ app: page }) => {
  await go(page, 'Settings');
  await page.getByRole('button', { name: /^Squat/ }).click();
  const start = page.locator('label').filter({ hasText: 'Start weight' }).locator('input');
  await start.fill('60');
  await start.blur();
  await go(page, 'Today');
  await expect(page.locator('li').filter({ hasText: 'Squat' }).getByText('60')).toBeVisible();
});

test('backup export downloads a JSON file', async ({ app: page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit offers the share sheet instead of a download');
  await loadDemoData(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^strength-5x5-\d{4}-\d{2}-\d{2}\.json$/);
});

test('PWA manifest and service worker are served', async ({ app: page }) => {
  const manifest = await (await page.request.get('./manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ short_name: '5x5', display: 'standalone' });
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker?.getRegistration())), { timeout: 10_000 }).toBe(true);
});
