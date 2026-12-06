import { test, expect, go } from './fixtures';
import type { Page } from '@playwright/test';

// Open Food Facts is mocked; block the service worker so page.route sees every request.
test.use({ serviceWorkers: 'block' });

const meal = (page: Page, name: string) => page.getByRole('region', { name });

async function createFood(page: Page, name: string, kcal: string, p: string, c: string, f: string) {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Calories').fill(kcal);
  await page.getByLabel('Protein').fill(p);
  await page.getByLabel('Carbs').fill(c);
  await page.getByLabel('Fat').fill(f);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

test('create a food from the picker, log it, edit and copy the meal', async ({ app: page }) => {
  await go(page, 'Food');
  await expect(page.getByRole('heading', { name: 'Food' })).toBeVisible();
  await meal(page, 'Breakfast').getByRole('button', { name: 'Add to Breakfast' }).click();
  await expect(page.getByRole('heading', { name: 'Add to Breakfast' })).toBeVisible();

  await page.getByRole('button', { name: '+ New food' }).click();
  await createFood(page, 'Rolled oats', '372', '13.5', '58.7', '7');

  // back in the picker with the portion sheet open for the new food
  await expect(page.getByRole('heading', { name: 'Rolled oats' })).toBeVisible();
  await page.getByLabel('Amount in grams').fill('80');
  await expect(page.getByText('298', { exact: true })).toBeVisible(); // 372 × 0.8
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Added Rolled oats');
  await page.getByRole('button', { name: 'Done' }).click();

  const breakfast = meal(page, 'Breakfast');
  await expect(breakfast).toContainText('Rolled oats');
  await expect(breakfast).toContainText('298 kcal');
  await expect(page.getByText('298 eaten')).toHaveCount(0); // no target yet → shows "Eaten"
  await expect(page.getByText('Eaten', { exact: true })).toBeVisible();

  // change the amount
  await breakfast.getByRole('button', { name: /Rolled oats/ }).click();
  await page.getByLabel('Amount (g)').fill('100');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(breakfast).toContainText('372 kcal');

  // next day: copy breakfast from yesterday
  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(page.getByText('Tomorrow')).toBeVisible();
  await meal(page, 'Breakfast').getByRole('button', { name: 'Copy from yesterday' }).click();
  await expect(meal(page, 'Breakfast')).toContainText('372 kcal');
});

test('recipe with cooked weight and portions, logged by portion', async ({ app: page }) => {
  await go(page, 'Food');
  await page.getByRole('link', { name: 'Foods & recipes' }).click();
  await page.getByRole('link', { name: '+ New food' }).click();
  await createFood(page, 'Rice dry', '350', '7', '78', '1');
  await page.getByRole('link', { name: '+ New food' }).click();
  await createFood(page, 'Chicken', '110', '23', '0', '2');

  await page.getByRole('link', { name: '+ New recipe' }).click();
  await page.getByLabel('Recipe name').fill('Chicken rice');
  for (const [name, grams] of [
    ['Rice dry', '200'],
    ['Chicken', '400'],
  ]) {
    await page.getByRole('button', { name: '+ Add ingredient' }).click();
    await page.getByRole('dialog', { name: 'Add ingredient' }).getByRole('button', { name: new RegExp(name) }).click();
    await page.getByLabel('Amount in grams').fill(grams);
    await page.getByRole('button', { name: 'Add ingredient', exact: true }).click();
  }
  // 700 + 440 = 1140 kcal; 1200 g cooked → 95 kcal/100 g; 4 portions of 300 g = 285 kcal
  await page.getByLabel('Cooked weight').fill('1200');
  await page.getByLabel('Portions').fill('4');
  await expect(page.getByText('1,140')).toBeVisible();
  await expect(page.getByText('285', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: 'Foods & recipes' })).toBeVisible();
  await expect(page.getByText('Chicken rice')).toBeVisible();

  await go(page, 'Food');
  await meal(page, 'Dinner').getByRole('button', { name: 'Add to Dinner' }).click();
  await page.getByRole('button', { name: 'Recipes' }).click();
  await page.getByRole('button', { name: /Chicken rice/ }).click();
  await page.getByRole('button', { name: '1 portion' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(meal(page, 'Dinner')).toContainText('300 g');
  await expect(meal(page, 'Dinner')).toContainText('285 kcal');
});

test('quick add and barcode lookup via Open Food Facts', async ({ app: page }) => {
  await page.route('https://world.openfoodfacts.org/api/v2/product/**', (route) =>
    route.fulfill({
      json: {
        status: 1,
        product: {
          code: '4000000000017',
          product_name: 'Protein pudding',
          brands: 'Acme',
          serving_quantity: 200,
          nutriments: { 'energy-kcal_100g': 75, proteins_100g: 10, carbohydrates_100g: 6, fat_100g: 1.5 },
        },
      },
    }),
  );
  await go(page, 'Food');
  await meal(page, 'Snacks').getByRole('button', { name: 'Add to Snacks' }).click();

  await page.getByRole('button', { name: 'Quick add kcal' }).click();
  await page.getByLabel('Calories').fill('250');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Added Quick add');

  // camera is unavailable in the test browser: the manual barcode field still works
  await page.getByRole('button', { name: 'Scan barcode' }).click();
  await page.getByLabel('Barcode', { exact: true }).fill('4000000000017');
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByRole('heading', { name: 'Protein pudding' })).toBeVisible();
  await page.getByRole('button', { name: '1 serving' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();

  const snacks = meal(page, 'Snacks');
  await expect(snacks).toContainText('Protein pudding (Acme)');
  await expect(snacks).toContainText('400 kcal'); // 250 + 150
});

test('profile, weigh-in and target', async ({ app: page }) => {
  await go(page, 'Settings');
  await page.getByRole('button', { name: 'Male', exact: true }).click();
  await page.getByLabel('Height in cm').fill('180');
  await page.getByLabel('Height in cm').blur();
  await page.getByLabel('Year of birth').fill(String(new Date().getFullYear() - 36));
  await page.getByLabel('Year of birth').blur();
  await page.getByLabel('Goal weight').fill('78');
  await page.getByLabel('Goal weight').blur();

  await go(page, 'Food');
  await expect(page.getByText(/For a daily calorie target, add your weight/)).toBeVisible();
  await page.getByLabel('Weight in kg').fill('85');
  await page.getByLabel('Weight in kg').blur();
  // 85 kg, 180 cm, 36 y, male: BMR 1800 × 1.55 = 2790, minus 550 for 0.5 kg/week = 2240
  await expect(page.getByText('Remaining')).toBeVisible();
  await expect(page.getByText('2,240 target')).toBeVisible();
  await expect(page.getByText('0/170 g')).toBeVisible(); // protein 2 g/kg

  await go(page, 'Progress');
  await page.getByRole('button', { name: 'Nutrition' }).click();
  await expect(page.getByText('Maintenance', { exact: true })).toBeVisible();
  await expect(page.getByText('Formula estimate')).toBeVisible();
});
