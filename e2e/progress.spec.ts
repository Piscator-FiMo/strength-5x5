import { test, expect, go, loadDemoData } from './fixtures';

const TABS = ['Overview', 'Lifts', 'Records', 'Body', 'Fatigue'] as const;

test('every chart is actually visible (non-zero size) on all progress tabs', async ({ app: page }) => {
  await loadDemoData(page);
  await go(page, 'Progress');
  for (const tab of TABS) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`tab=${tab.toLowerCase()}`));
    const charts = page.locator('x-vue-echarts');
    const n = await charts.count();
    for (let i = 0; i < n; i++) {
      const chart = charts.nth(i);
      await chart.scrollIntoViewIfNeeded();
      await expect(chart.locator('canvas').first()).toBeVisible();
      const box = (await chart.boundingBox())!;
      expect(box.height, `${tab} chart ${i} height`).toBeGreaterThan(120);
      expect(box.width, `${tab} chart ${i} width`).toBeGreaterThan(200);
    }
    if (tab !== 'Records') expect(n, `${tab} has charts`).toBeGreaterThan(0);
  }
});

test('lifts tab: progression chart, goal and ETA', async ({ app: page }) => {
  await loadDemoData(page);
  await page.goto('./#/analytics?tab=lifts');
  await expect(page.getByText('Squat progression')).toBeVisible();
  await expect(page.locator('x-vue-echarts canvas').first()).toBeVisible();

  await page.getByPlaceholder('Target working weight').fill('150');
  await page.getByRole('button', { name: 'Set', exact: true }).click();
  await expect(page.getByText(/kg to go/)).toBeVisible();
  await expect(page.getByText(/kg\/week: ~\d+ weeks|No upward trend/)).toBeVisible();

  // switching lifts swaps the chart title
  await page.getByRole('button', { name: 'Deadlift', exact: true }).click();
  await expect(page.getByText('Deadlift progression')).toBeVisible();
});

test('overview: streak, totals, calendar and kg/% toggle', async ({ app: page }) => {
  await loadDemoData(page);
  await go(page, 'Progress');
  await expect(page.getByText('Streak')).toBeVisible();
  await expect(page.getByText('Strength total')).toBeVisible();
  await expect(page.getByText('Training calendar')).toBeVisible();
  await page.getByRole('button', { name: '% gain' }).click();
  await expect(page.getByRole('button', { name: '% gain' })).toHaveAttribute('aria-pressed', 'true');
});

test('records and body tabs show milestones and strength levels', async ({ app: page }) => {
  await loadDemoData(page);
  await page.goto('./#/analytics?tab=records');
  await expect(page.getByText(/Milestones · \d+ earned/)).toBeVisible();
  await expect(page.getByText('First workout')).toBeVisible();

  await page.getByRole('button', { name: 'Body', exact: true }).click();
  await page.getByRole('button', { name: 'Male', exact: true }).click();
  await expect(page.getByText(/est\. 1RM to (Novice|Intermediate|Advanced|Elite)/).first()).toBeVisible();
});

test('empty state before any workout', async ({ app: page }) => {
  await go(page, 'Progress');
  await expect(page.getByText('Log a few workouts')).toBeVisible();
});
