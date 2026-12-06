import { describe, expect, it } from 'vitest';
import type { Food, FoodEntry, NutritionProfile } from '../types';
import { DEFAULT_NUTRITION } from '../db/seed';
import {
  adaptiveTdee,
  bmr,
  dailyTarget,
  estimateTdee,
  formulaTdee,
  mealForTime,
  projectGoalDate,
  recipePer100,
  recipePortionG,
  scale,
  searchFoods,
  sumEntries,
  trendRate,
  weightTrend,
} from './nutrition';
import { bodyweightSeries, currentBodyweight } from './stats';
import { isoDate } from './util';

const food = (id: string, per100: Food['per100'], extra: Partial<Food> = {}): Food => ({ id, name: id, per100, source: 'custom', useCount: 0, ...extra });
const rice = food('rice', { kcal: 350, protein: 7, carbs: 78, fat: 1 });
const chicken = food('chicken', { kcal: 110, protein: 23, carbs: 0, fat: 2 });
const oil = food('oil', { kcal: 900, protein: 0, carbs: 0, fat: 100 });
const byId = new Map([rice, chicken, oil].map((f) => [f.id, f]));

const NOW = new Date(2026, 5, 1, 12);
const day = (offset: number) => isoDate(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + offset));
const entry = (date: string, kcal: number): FoodEntry => ({
  id: `${date}-${kcal}`,
  date,
  meal: 'lunch',
  name: 'x',
  nutrients: { kcal, protein: 0, carbs: 0, fat: 0 },
  source: 'quick',
  loggedAt: 0,
});

describe('nutrient math', () => {
  it('scales per-100 g values', () => {
    expect(scale(rice.per100, 50)).toEqual({ kcal: 175, protein: 3.5, carbs: 39, fat: 0.5 });
  });

  it('sums entries', () => {
    expect(sumEntries([entry('a', 300), entry('a', 450)]).kcal).toBe(750);
  });

  it('computes recipe values per 100 g of raw weight without a cooked weight', () => {
    // 100 g rice + 200 g chicken + 10 g oil = 350 + 220 + 90 = 660 kcal in 310 g
    const r = { ingredients: [{ foodId: 'rice', grams: 100 }, { foodId: 'chicken', grams: 200 }, { foodId: 'oil', grams: 10 }] };
    expect(recipePer100(r, byId).kcal).toBeCloseTo((660 / 310) * 100, 5);
  });

  it('uses the cooked weight: rice absorbs water, energy stays the same', () => {
    const r = { ingredients: [{ foodId: 'rice', grams: 100 }], cookedWeightG: 250, portions: 2 };
    expect(recipePer100(r, byId).kcal).toBeCloseTo(140, 5);
    expect(recipePortionG(r, byId)).toBe(125);
  });

  it('ignores ingredients whose food was deleted', () => {
    const r = { ingredients: [{ foodId: 'rice', grams: 100 }, { foodId: 'gone', grams: 100 }] };
    expect(recipePer100(r, byId).kcal).toBe(350);
  });
});

describe('energy expenditure', () => {
  it('Mifflin-St Jeor', () => {
    expect(bmr('male', 80, 180, 30)).toBe(800 + 1125 - 150 + 5);
    expect(bmr('female', 60, 165, 40)).toBeCloseTo(600 + 1031.25 - 200 - 161, 5);
    expect(bmr(undefined, 80, 180, 30)).toBeNull();
    const p: NutritionProfile = { ...DEFAULT_NUTRITION, heightCm: 180, birthYear: 1996 };
    expect(formulaTdee(p, 'male', 80, NOW)).toBeCloseTo(1780 * 1.55, 5);
    expect(formulaTdee(DEFAULT_NUTRITION, 'male', 80, NOW)).toBeNull();
  });
});

describe('weight trend', () => {
  it('interpolates gaps and smooths noise', () => {
    const t = weightTrend([
      { date: day(0), kg: 80 },
      { date: day(4), kg: 84 },
    ]);
    expect(t.map((p) => p.date)).toEqual([day(0), day(1), day(2), day(3), day(4)]);
    expect(t[0].trend).toBe(80);
    expect(t[1].kg).toBeUndefined();
    expect(t[4].kg).toBe(84);
    // smoothed value moves only a little towards the jump
    expect(t[4].trend).toBeGreaterThan(80);
    expect(t[4].trend).toBeLessThan(81.5);
  });

  it('reports the rate in kg/week', () => {
    const pts = Array.from({ length: 80 }, (_, i) => ({ date: day(i - 79), kg: 90 - (0.5 * i) / 7 }));
    expect(trendRate(weightTrend(pts))).toBeCloseTo(-0.5, 1);
  });
});

describe('adaptive maintenance', () => {
  const weights = Array.from({ length: 60 }, (_, i) => ({ date: day(i - 60), kg: 90 - (0.5 * i) / 7 }));
  const trend = weightTrend(weights);

  it('derives TDEE from intake and trend: 2500 kcal while losing 0.5 kg/week ≈ 3050', () => {
    const entries = Array.from({ length: 28 }, (_, i) => entry(day(-1 - i), 2500));
    const a = adaptiveTdee(entries, trend, NOW)!;
    expect(a.days).toBe(28);
    expect(a.rateKgWeek).toBeCloseTo(-0.5, 1);
    expect(a.tdee).toBeGreaterThan(3000);
    expect(a.tdee).toBeLessThan(3100);
  });

  it('skips barely logged days and today, and needs a week of data', () => {
    const entries = [...Array.from({ length: 6 }, (_, i) => entry(day(-1 - i), 2500)), entry(day(-8), 300), entry(day(0), 2500)];
    expect(adaptiveTdee(entries, trend, NOW)).toBeNull();
  });

  it('needs weigh-ins', () => {
    const entries = Array.from({ length: 28 }, (_, i) => entry(day(-1 - i), 2500));
    expect(adaptiveTdee(entries, [], NOW)).toBeNull();
  });

  it('blends towards the measured value and clamps outliers', () => {
    const a = { tdee: 3000, days: 7, avgIntake: 2500, rateKgWeek: -0.5 };
    expect(estimateTdee(2600, null)).toMatchObject({ tdee: 2600, source: 'formula' });
    const b = estimateTdee(2600, a)!;
    expect(b.source).toBe('blend');
    expect(b.tdee).toBeCloseTo(2600 + 400 / 3, 5);
    expect(estimateTdee(2600, { ...a, days: 30 })!.tdee).toBe(3000);
    expect(estimateTdee(2000, { ...a, tdee: 4500, days: 30 })!.tdee).toBe(2600); // +30 % cap
    expect(estimateTdee(null, a)).toMatchObject({ tdee: 3000, source: 'adaptive' });
  });
});

describe('daily target', () => {
  const p: NutritionProfile = { ...DEFAULT_NUTRITION, goalWeightKg: 75 };

  it('subtracts the planned deficit and splits macros', () => {
    const t = dailyTarget(p, 'male', 85, 2800, 1800)!;
    expect(t.kcal).toBe(2250); // 2800 − 550
    expect(t.protein).toBe(170);
    expect(t.fat).toBe(63);
    expect(t.carbs).toBe(Math.round((2250 - 170 * 4 - 63 * 9) / 4));
    expect(t.floored).toBe(false);
  });

  it('caps the rate at 1 % of bodyweight per week', () => {
    const t = dailyTarget({ ...p, ratePerWeekKg: 1.5, goalWeightKg: 50 }, 'female', 60, 2300, 1300)!;
    expect(t.rateKgWeek).toBe(0.6);
    expect(t.kcal).toBe(1640);
  });

  it('never goes below the floor', () => {
    const t = dailyTarget({ ...p, ratePerWeekKg: 1, goalWeightKg: 50 }, 'female', 70, 1700, 1350)!;
    expect(t.kcal).toBe(1350);
    expect(t.floored).toBe(true);
  });

  it('maintains once the goal is reached; manual mode uses the fixed number', () => {
    expect(dailyTarget(p, 'male', 74.5, 2600, 1700)!.kcal).toBe(2600);
    expect(dailyTarget({ ...p, targetMode: 'manual', manualKcal: 2000 }, 'male', 80, null, null)!.kcal).toBe(2000);
    expect(dailyTarget(p, 'male', 80, null, null)).toBeNull();
  });

  it('projects the goal date', () => {
    const d = projectGoalDate(80, -0.5, 75, NOW)!;
    expect(Math.round((d.getTime() - NOW.getTime()) / 86_400_000)).toBe(70);
    expect(projectGoalDate(80, 0.2, 75, NOW)).toBeNull();
  });
});

describe('helpers', () => {
  it('searches local foods by all words, recently used first', () => {
    const foods = [food('a', rice.per100, { name: 'Basmati rice', lastUsedAt: 1 }), food('b', rice.per100, { name: 'Rice cakes', brand: 'Acme', lastUsedAt: 5 })];
    expect(searchFoods(foods, 'rice').map((f) => f.id)).toEqual(['b', 'a']);
    expect(searchFoods(foods, 'acme rice').map((f) => f.id)).toEqual(['b']);
  });

  it('suggests a meal from the time of day', () => {
    expect(mealForTime(new Date(2026, 0, 1, 7))).toBe('breakfast');
    expect(mealForTime(new Date(2026, 0, 1, 19))).toBe('dinner');
  });

  it('merges weigh-ins with workout bodyweight, weigh-in wins on the same day', () => {
    const s = { id: 's', date: new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 2, 18).toISOString(), templateId: '', templateName: '', status: 'done' as const, deload: false, entries: [], startedAt: 0, bodyweight: 82 };
    const w = [{ date: day(-2), kg: 81 }, { date: day(-1), kg: 80.5 }];
    expect(bodyweightSeries([s], w).map((p) => p.bw)).toEqual([81, 80.5]);
    expect(currentBodyweight([s], undefined, w)).toBe(80.5);
  });
});
