import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addQuickEntry,
  copyMeal,
  ensureFood,
  exportData,
  importData,
  logFood,
  resetAll,
  saveFood,
  saveRecipe,
  saveWeighIn,
  setEntryGrams,
  updateNutritionProfile,
} from './repo';
import type { Food } from '../types';

const rice: Food = { id: 'rice', name: 'Rice', per100: { kcal: 350, protein: 7, carbs: 78, fat: 1 }, source: 'custom', useCount: 0 };
const sauce: Food = { id: 'sauce', name: 'Sauce', per100: { kcal: 100, protein: 2, carbs: 10, fat: 5 }, source: 'custom', useCount: 0 };

describe('nutrition repo (IndexedDB)', () => {
  beforeEach(async () => {
    await db.open();
    await resetAll();
  });

  it('logs a food with a nutrient snapshot and remembers the amount', async () => {
    await saveFood(rice);
    const id = await logFood(rice, 80, '2026-06-01', 'lunch');
    const e = (await db.foodEntries.get(id))!;
    expect(e.nutrients.kcal).toBeCloseTo(280);
    expect(e.nutrients.protein).toBeCloseTo(5.6);
    expect(e.nutrients.carbs).toBeCloseTo(62.4);
    const f = (await db.foods.get('rice'))!;
    expect(f.lastGrams).toBe(80);
    expect(f.useCount).toBe(1);

    // editing the food later does not change history
    await saveFood({ ...rice, per100: { ...rice.per100, kcal: 1000 } });
    expect((await db.foodEntries.get(id))!.nutrients.kcal).toBeCloseTo(280);

    // changing the amount scales the snapshot
    await setEntryGrams(e, 160);
    expect((await db.foodEntries.get(id))!.nutrients.kcal).toBeCloseTo(560);
  });

  it('computes recipe values from the cooked weight and updates them when an ingredient changes', async () => {
    await saveFood(rice);
    await saveFood(sauce);
    await saveRecipe({
      id: 'dish',
      name: 'Rice with sauce',
      per100: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
      source: 'recipe',
      useCount: 0,
      recipe: { ingredients: [{ foodId: 'rice', grams: 200 }, { foodId: 'sauce', grams: 300 }], cookedWeightG: 1000, portions: 4 },
    });
    let dish = (await db.foods.get('dish'))!;
    expect(dish.per100.kcal).toBe(100); // (700 + 300) kcal in 1000 g
    expect(dish.servingG).toBe(250);

    await saveFood({ ...sauce, per100: { ...sauce.per100, kcal: 200 } });
    dish = (await db.foods.get('dish'))!;
    expect(dish.per100.kcal).toBe(130);
  });

  it('quick add, copy a meal, weigh-ins (one per day)', async () => {
    await addQuickEntry('2026-06-01', 'breakfast', '', { kcal: 400, protein: 20, carbs: 40, fat: 15 });
    await addQuickEntry('2026-06-01', 'lunch', 'Canteen', { kcal: 700, protein: 0, carbs: 0, fat: 0 });
    expect(await copyMeal('2026-06-01', 'breakfast', '2026-06-02')).toBe(1);
    const copied = await db.foodEntries.where('date').equals('2026-06-02').toArray();
    expect(copied.map((e) => [e.name, e.meal, e.nutrients.kcal])).toEqual([['Quick add', 'breakfast', 400]]);

    await saveWeighIn('2026-06-01', 80);
    await saveWeighIn('2026-06-01', 79.6);
    expect(await db.weighIns.toArray()).toEqual([{ id: '2026-06-01', date: '2026-06-01', kg: 79.6 }]);
    await saveWeighIn('2026-06-01', null);
    expect(await db.weighIns.count()).toBe(0);
  });

  it('keeps both of two quick profile edits', async () => {
    await Promise.all([updateNutritionProfile({ heightCm: 180 }), updateNutritionProfile({ birthYear: 1990 })]);
    expect((await db.meta.get('nutrition'))!.value).toMatchObject({ heightCm: 180, birthYear: 1990, activity: 1.55 });
  });

  it('reuses a stored food with the same barcode', async () => {
    const a = await ensureFood({ ...rice, id: 'off-1', barcode: '4000000000001', source: 'off' });
    const b = await ensureFood({ ...rice, id: 'other', barcode: '4000000000001', source: 'off' });
    expect(b.id).toBe(a.id);
    expect(await db.foods.count()).toBe(1);
  });

  it('backs up and restores nutrition data; a version 1 backup keeps it', async () => {
    await saveFood(rice);
    await logFood(rice, 100, '2026-06-01', 'lunch');
    await saveWeighIn('2026-06-01', 80);
    const v2 = JSON.parse(JSON.stringify(await exportData()));
    expect(v2.version).toBe(2);

    await resetAll();
    expect(await db.foodEntries.count()).toBe(0);
    await importData(v2);
    expect([await db.foods.count(), await db.foodEntries.count(), await db.weighIns.count()]).toEqual([1, 1, 1]);

    const v1 = { ...v2, version: 1, foods: undefined, foodEntries: undefined, weighIns: undefined, nutrition: undefined };
    await importData(JSON.parse(JSON.stringify(v1)));
    expect(await db.foodEntries.count()).toBe(1);
  });
});
