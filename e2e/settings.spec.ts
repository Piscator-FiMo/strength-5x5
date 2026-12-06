import { test, expect, go } from './fixtures';

// Playwright types and moves between fields far faster than a person, which used to lose edits:
// a save re-rendered the page and reset the next field, or two saves overwrote each other.
test('rapid settings edits are all kept', async ({ app: page }) => {
  await go(page, 'Settings');
  await page.getByRole('button', { name: /^Squat/ }).click();
  const card = page.locator('div').filter({ has: page.getByText('Rest after miss (s)') }).last();

  await card.getByLabel('Increment (kg)').fill('5');
  await card.getByLabel('Bar (kg)').fill('15');
  await card.getByLabel('Rest after success (s)').fill('200');
  await card.getByLabel('Name').fill('Back squat');
  await card.getByLabel('Rest after miss (s)').fill('240');
  await card.getByLabel('Rest after miss (s)').blur();

  // two plate toggles back to back
  await page.getByRole('button', { name: '25 kg', exact: true }).click();
  await page.getByRole('button', { name: '1.25 kg', exact: true }).click();

  // wait until the saves are reflected (a reload right after a click can abort the pending write)
  await expect(page.getByRole('button', { name: '1.25 kg', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: /^Back squat/ })).toContainText('+5 kg · 200/240 s');
  await page.reload();
  await go(page, 'Settings');
  await page.getByRole('button', { name: /^Back squat/ }).click();
  await expect(page.getByLabel('Increment (kg)')).toHaveValue('5');
  await expect(page.getByLabel('Bar (kg)')).toHaveValue('15');
  await expect(page.getByLabel('Rest after success (s)')).toHaveValue('200');
  await expect(page.getByLabel('Rest after miss (s)')).toHaveValue('240');
  await expect(page.getByRole('button', { name: '25 kg', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: '1.25 kg', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: '20 kg', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
