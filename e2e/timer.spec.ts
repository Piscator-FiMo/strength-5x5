import { test, expect, go } from './fixtures';
import type { Page } from '@playwright/test';

type Logged = { kind: string; at: number };

/** Record played sounds (via the app's __soundLog hook) and Audio Session API changes. */
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __soundLog: Logged[]; __sessionLog: string[] };
    w.__soundLog = [];
    w.__sessionLog = [];
    let type = 'auto';
    const session = {
      get type() {
        return type;
      },
      set type(v: string) {
        type = v;
        w.__sessionLog.push(v);
      },
    };
    Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true });
  });
}

async function shortRest(page: Page, seconds: number) {
  await go(page, 'Settings');
  await page.getByRole('button', { name: /^Squat/ }).click();
  const input = page.locator('label').filter({ hasText: 'Rest after success' }).locator('input');
  await input.fill(String(seconds));
  await input.blur();
}

async function startAndLogFirstSet(page: Page) {
  await go(page, 'Today');
  await page.getByRole('button', { name: 'Start Workout A' }).click();
  await page.locator('button[aria-label^="Log set"]').first().click();
  await expect(page.getByText('Rest', { exact: true })).toBeVisible();
}

const sounds = (page: Page) => page.evaluate(() => (window as unknown as { __soundLog: Logged[] }).__soundLog);
const sessionTypes = (page: Page) => page.evaluate(() => (window as unknown as { __sessionLog: string[] }).__sessionLog);

test('rest end: 3-2-1 countdown, end beep, GO flash, never takes audio focus', async ({ page }) => {
  await instrument(page);
  page.on('dialog', (d) => d.accept());
  await page.goto('./');
  await shortRest(page, 5);
  await startAndLogFirstSet(page);

  await expect(page.getByTestId('go-flash')).toBeVisible({ timeout: 8000 });
  await expect.poll(async () => (await sounds(page)).map((s) => s.kind), { timeout: 3000 }).toEqual(['tick', 'tick', 'tick', 'end']);

  // ticks about 1 s apart, end about 1 s after the last tick
  const log = await sounds(page);
  for (let i = 1; i < log.length; i++) expect(log[i].at - log[i - 1].at).toBeGreaterThan(600);
  for (let i = 1; i < log.length; i++) expect(log[i].at - log[i - 1].at).toBeLessThan(1500);

  // Audio session only ever set to 'ambient' (mixes with music, never pauses it)
  expect(await sessionTypes(page)).toContain('ambient');
  expect(new Set(await sessionTypes(page))).toEqual(new Set(['ambient']));

  // flash disappears again and the timer shows "Go!"
  await expect(page.getByTestId('go-flash')).toBeHidden({ timeout: 3000 });
  await expect(page.getByText('Go! Next set')).toBeVisible();
});

test('countdown can be switched off', async ({ page }) => {
  await instrument(page);
  page.on('dialog', (d) => d.accept());
  await page.goto('./');
  await go(page, 'Settings');
  await page.getByLabel('3-2-1 countdown beeps').uncheck();
  await shortRest(page, 3);
  await startAndLogFirstSet(page);

  await expect(page.getByTestId('go-flash')).toBeVisible({ timeout: 6000 });
  await expect.poll(async () => (await sounds(page)).map((s) => s.kind), { timeout: 3000 }).toEqual(['end']);
});

test('no sound at all when beeps are disabled, but the flash still shows', async ({ page }) => {
  await instrument(page);
  page.on('dialog', (d) => d.accept());
  await page.goto('./');
  await go(page, 'Settings');
  await page.getByLabel('Beep when rest is over').uncheck();
  await shortRest(page, 2);
  await startAndLogFirstSet(page);
  await expect(page.getByTestId('go-flash')).toBeVisible({ timeout: 5000 });
  expect(await sounds(page)).toEqual([]);
});
