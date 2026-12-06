import { test, expect, go, skipRest } from './fixtures';

const emptySets = 'button[aria-label^="Log set"]';

test('full workout: log sets, rest timer, finish, progression', async ({ app: page }) => {
  await expect(page.getByText('Next workout')).toBeVisible();
  await page.getByRole('button', { name: 'Start Workout A' }).click();
  await expect(page).toHaveURL(/#\/live$/);
  await expect(page.locator(emptySets)).toHaveCount(15); // squat, bench, row × 5 sets

  // First tap logs 5 reps and starts the normal rest timer
  const first = page.locator('section').filter({ hasText: 'Squat' }).getByRole('button', { name: /reps|Log set/ }).first();
  await first.click();
  await expect(first).toHaveText('5');
  await expect(page.getByText('Rest', { exact: true })).toBeVisible();
  await expect(page.getByText(/Up next: Squat · set 2/)).toBeVisible();

  // Second tap = missed rep → longer "missed reps" rest
  await first.click();
  await expect(first).toHaveText('4');
  await expect(page.getByText('Rest (missed reps)')).toBeVisible();

  // +30 s changes the countdown, Skip hides the timer
  await page.getByRole('button', { name: '+30' }).click();
  await skipRest(page);
  await expect(page.getByRole('button', { name: '+30' })).toBeHidden();

  // Complete every remaining set
  for (let left = await page.locator(emptySets).count(); left > 0; left--) {
    await page.locator(emptySets).first().click();
    // wait until the tap is saved, or the next click would hit the same set again (5 → 4 reps)
    await expect(page.locator(emptySets)).toHaveCount(left - 1);
    await skipRest(page);
  }

  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: '8', exact: true }).click();
  await page.getByPlaceholder('kg').fill('80');
  await page.getByRole('button', { name: 'Save workout' }).click();

  // Summary: achievements + next weights (squat failed → repeat 40, bench succeeded → 32.5)
  await expect(page).toHaveURL(/#\/session\//);
  await expect(page.getByText('Achievements')).toBeVisible();
  await expect(page.getByText('First workout')).toBeVisible();
  const next = page.locator('section').filter({ hasText: 'Next time' });
  await expect(next.getByRole('listitem').filter({ hasText: 'Bench Press' })).toContainText('32.5 kg');
  await expect(next.getByRole('listitem').filter({ hasText: 'Squat' })).toContainText(/40 kg.*Missed reps at 40 kg/);

  // Today now suggests Workout B with the progressed squat
  await go(page, 'Today');
  await expect(page.getByRole('button', { name: 'Start Workout B' })).toBeVisible();

  // History lists the session
  await go(page, 'History');
  await expect(page.getByText('1 workouts')).toBeVisible();
  await expect(page.getByText(/Workout A/)).toBeVisible();
});

test('an active workout survives a reload, including the rest timer', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Start Workout A' }).click();
  await page.locator(emptySets).first().click();
  await expect(page.getByText('Rest', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/#\/live$/);
  await expect(page.locator(emptySets)).toHaveCount(14);
  await expect(page.getByText('Rest', { exact: true })).toBeVisible();

  // Home shows a resume card
  await page.getByRole('button', { name: '‹ Home' }).click();
  await expect(page.getByText('Workout in progress')).toBeVisible();
});

test('changing the weight updates the plate breakdown', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Start Workout A' }).click();
  const squat = page.locator('section').filter({ hasText: 'Squat' });
  await expect(squat.getByText('10 / side')).toBeVisible(); // 40 kg = 20 bar + 10 per side
  await squat.getByRole('button', { name: 'Increase weight' }).click();
  await expect(squat.getByLabel('Weight in kg')).toHaveValue('42.5');
  await expect(squat.getByText('10 + 1.25 / side')).toBeVisible();
});

test('discarding a workout returns home without saving', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Start Workout A' }).click();
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await go(page, 'History');
  await expect(page.getByText('No workouts yet')).toBeVisible();
});
