import type { Food, FoodEntry, Nutrients, NutritionProfile, Recipe, Settings } from '../types';
import { DAY_MS, isoDate, parseIsoDate } from './util';

/** Energy in one kg of body weight change (mostly fat tissue). */
export const KCAL_PER_KG = 7700;
/** A day counts for the maintenance estimate only if at least this much was logged (skips forgotten days). */
export const MIN_LOGGED_KCAL = 800;
/** Logged days needed before the adaptive estimate is trusted fully. */
export const FULL_TRUST_DAYS = 21;
export const MIN_ADAPTIVE_DAYS = 7;

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

// ───────────────────────── nutrient math ─────────────────────────

export function scale(per100: Nutrients, grams: number): Nutrients {
  const f = grams / 100;
  return { kcal: per100.kcal * f, protein: per100.protein * f, carbs: per100.carbs * f, fat: per100.fat * f };
}

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
}

export function sumNutrients(list: Nutrients[]): Nutrients {
  return list.reduce(addNutrients, ZERO);
}

export function sumEntries(entries: Pick<FoodEntry, 'nutrients'>[]): Nutrients {
  return sumNutrients(entries.map((e) => e.nutrients));
}

export interface RecipeTotals {
  total: Nutrients;
  rawWeightG: number;
  /** weight the per-100 g values refer to: cooked weight if given, else raw sum */
  weightG: number;
  /** ingredients whose food no longer exists */
  missing: number;
}

export function recipeTotals(recipe: Recipe, foodsById: Map<string, Food>): RecipeTotals {
  let total = ZERO;
  let rawWeightG = 0;
  let missing = 0;
  for (const ing of recipe.ingredients) {
    const f = foodsById.get(ing.foodId);
    if (!f) {
      missing += 1;
      continue;
    }
    total = addNutrients(total, scale(f.per100, ing.grams));
    rawWeightG += ing.grams;
  }
  const weightG = recipe.cookedWeightG && recipe.cookedWeightG > 0 ? recipe.cookedWeightG : rawWeightG;
  return { total, rawWeightG, weightG, missing };
}

/** Nutrients per 100 g of the finished dish. Cooking changes weight (water), not energy. */
export function recipePer100(recipe: Recipe, foodsById: Map<string, Food>): Nutrients {
  const t = recipeTotals(recipe, foodsById);
  return t.weightG > 0 ? scale(t.total, (100 / t.weightG) * 100) : ZERO;
}

/** Grams in one portion of the dish, if it is split into portions. */
export function recipePortionG(recipe: Recipe, foodsById: Map<string, Food>): number | undefined {
  if (!recipe.portions || recipe.portions <= 0) return undefined;
  const w = recipeTotals(recipe, foodsById).weightG;
  return w > 0 ? w / recipe.portions : undefined;
}

// ───────────────────────── energy expenditure ─────────────────────────

/** Mifflin-St Jeor basal metabolic rate (kcal/day). Null if height, age or sex is missing. */
export function bmr(sex: Settings['sex'], kg: number, heightCm?: number, age?: number): number | null {
  if (!sex || !heightCm || !age || !(kg > 0)) return null;
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function ageAt(birthYear: number | undefined, now: Date): number | undefined {
  return birthYear ? now.getFullYear() - birthYear : undefined;
}

export function profileBmr(p: NutritionProfile, sex: Settings['sex'], kg: number, now = new Date()): number | null {
  return bmr(sex, kg, p.heightCm, ageAt(p.birthYear, now));
}

export function formulaTdee(p: NutritionProfile, sex: Settings['sex'], kg: number, now = new Date()): number | null {
  const b = profileBmr(p, sex, kg, now);
  return b === null ? null : b * p.activity;
}

// ───────────────────────── weight trend ─────────────────────────

export interface DayWeight {
  /** yyyy-mm-dd */
  date: string;
  kg: number;
}

export interface TrendPoint {
  date: string;
  /** measured weight that day, if any */
  kg?: number;
  /** smoothed weight */
  trend: number;
}

/**
 * Daily exponentially smoothed weight (as in "The Hacker's Diet"): evens out water and food
 * swings so the real direction shows. Days without a weigh-in are interpolated linearly.
 */
export function weightTrend(points: DayWeight[], alpha = 0.1): TrendPoint[] {
  const byDay = new Map<string, number>();
  for (const p of points) if (p.kg > 0) byDay.set(p.date, p.kg);
  const days = [...byDay.keys()].sort();
  if (!days.length) return [];
  const out: TrendPoint[] = [];
  let trend = byDay.get(days[0])!;
  for (let i = 0; i < days.length; i++) {
    const d0 = parseIsoDate(days[i]);
    const kg0 = byDay.get(days[i])!;
    const next = days[i + 1];
    const gap = next ? Math.round((parseIsoDate(next).getTime() - d0.getTime()) / DAY_MS) : 1;
    const kg1 = next ? byDay.get(next)! : kg0;
    for (let k = 0; k < gap; k++) {
      const value = kg0 + ((kg1 - kg0) * k) / gap;
      trend = out.length ? trend + alpha * (value - trend) : value;
      out.push({ date: isoDate(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + k)), kg: k === 0 ? kg0 : undefined, trend });
    }
  }
  return out;
}

/** Least-squares slope of the trend in kg/day over the given points. */
function slopePerDay(pts: TrendPoint[]): number | null {
  if (pts.length < 2) return null;
  const xs = pts.map((p) => parseIsoDate(p.date).getTime() / DAY_MS);
  const ys = pts.map((p) => p.trend);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den ? num / den : null;
}

/** Trend change in kg/week over the last `days` days (negative = losing). */
export function trendRate(trend: TrendPoint[], days = 21): number | null {
  if (!trend.length) return null;
  const last = parseIsoDate(trend[trend.length - 1].date).getTime();
  const win = trend.filter((p) => last - parseIsoDate(p.date).getTime() < days * DAY_MS);
  if (win.length < 7) return null;
  const s = slopePerDay(win);
  return s === null ? null : s * 7;
}

// ───────────────────────── daily totals ─────────────────────────

export function dailyTotals(entries: FoodEntry[]): Map<string, Nutrients> {
  const m = new Map<string, Nutrients>();
  for (const e of entries) m.set(e.date, addNutrients(m.get(e.date) ?? ZERO, e.nutrients));
  return m;
}

// ───────────────────────── adaptive maintenance ─────────────────────────

export interface AdaptiveEstimate {
  /** estimated maintenance calories (kcal/day) */
  tdee: number;
  /** logged days used */
  days: number;
  avgIntake: number;
  /** trend change in kg/week over the window */
  rateKgWeek: number;
}

/**
 * Energy balance: what you ate minus what the body stored. Uses the last `windowDays` complete days
 * (today is excluded); only days with a real log count. Needs a weight trend over most of the window.
 */
export function adaptiveTdee(entries: FoodEntry[], trend: TrendPoint[], now = new Date(), windowDays = 28): AdaptiveEstimate | null {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()); // today 00:00, excluded
  const start = new Date(end.getTime() - windowDays * DAY_MS);
  const startKey = isoDate(start);
  const endKey = isoDate(end);
  const totals = dailyTotals(entries);
  const logged = [...totals.entries()].filter(([d, n]) => d >= startKey && d < endKey && n.kcal >= MIN_LOGGED_KCAL);
  if (logged.length < MIN_ADAPTIVE_DAYS) return null;

  const first = logged.map(([d]) => d).sort()[0];
  const win = trend.filter((p) => p.date >= first && p.date < endKey);
  const measured = win.filter((p) => p.kg !== undefined).length;
  if (win.length < 10 || measured < 3) return null;
  const slope = slopePerDay(win);
  if (slope === null) return null;

  const avgIntake = logged.reduce((a, [, n]) => a + n.kcal, 0) / logged.length;
  return { tdee: avgIntake - slope * KCAL_PER_KG, days: logged.length, avgIntake, rateKgWeek: slope * 7 };
}

export interface TdeeEstimate {
  tdee: number;
  source: 'formula' | 'adaptive' | 'blend';
  /** 0..1 weight of the adaptive estimate */
  confidence: number;
  formula: number | null;
  adaptive: AdaptiveEstimate | null;
}

/**
 * Starts with the formula and shifts towards the measured value as logged days accumulate.
 * The measured value is clamped to ±30 % of the formula to absorb logging gaps and water swings.
 */
export function estimateTdee(formula: number | null, adaptive: AdaptiveEstimate | null): TdeeEstimate | null {
  if (!adaptive) return formula === null ? null : { tdee: formula, source: 'formula', confidence: 0, formula, adaptive };
  let a = Math.min(5000, Math.max(1200, adaptive.tdee));
  if (formula === null) return { tdee: a, source: 'adaptive', confidence: 1, formula, adaptive };
  a = Math.min(formula * 1.3, Math.max(formula * 0.7, a));
  const w = Math.min(1, adaptive.days / FULL_TRUST_DAYS);
  return { tdee: formula + (a - formula) * w, source: w >= 1 ? 'adaptive' : 'blend', confidence: w, formula, adaptive };
}

// ───────────────────────── targets ─────────────────────────

export interface DailyTarget extends Nutrients {
  /** planned loss rate actually used (kg/week) */
  rateKgWeek: number;
  /** true if the safety floor raised the calories */
  floored: boolean;
}

/** Minimum daily calories regardless of the plan. */
export function calorieFloor(sex: Settings['sex'], bmrKcal: number | null): number {
  return Math.max(bmrKcal ?? 0, sex === 'female' ? 1200 : 1500);
}

/**
 * Daily calories for the planned loss rate (capped at 1 % of bodyweight per week; 0 once the goal
 * weight is reached), never below the floor. Protein by bodyweight, fat by share, carbs fill the rest.
 */
export function dailyTarget(
  p: NutritionProfile,
  sex: Settings['sex'],
  kg: number,
  tdee: number | null,
  bmrKcal: number | null,
): DailyTarget | null {
  let kcal: number;
  let rate = 0;
  let floored = false;
  if (p.targetMode === 'manual') {
    if (!p.manualKcal) return null;
    kcal = p.manualKcal;
  } else {
    if (tdee === null) return null;
    const reached = p.goalWeightKg !== undefined && kg <= p.goalWeightKg;
    rate = reached ? 0 : Math.max(0, Math.min(p.ratePerWeekKg, kg * 0.01));
    kcal = tdee - (rate * KCAL_PER_KG) / 7;
    const floor = calorieFloor(sex, bmrKcal);
    if (kcal < floor) {
      kcal = floor;
      floored = true;
    }
    kcal = Math.round(kcal / 10) * 10;
  }
  const protein = Math.round(p.proteinPerKg * kg);
  const fat = Math.round((p.fatPct * kcal) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat, rateKgWeek: rate, floored };
}

/** When the trend reaches the goal at the current rate (kg/week, negative = losing). */
export function projectGoalDate(currentKg: number, rateKgWeek: number | null, goalKg: number, from: Date): Date | null {
  const diff = goalKg - currentKg;
  if (Math.abs(diff) < 0.05) return from;
  if (!rateKgWeek || Math.sign(rateKgWeek) !== Math.sign(diff)) return null;
  const weeks = diff / rateKgWeek;
  return weeks > 104 ? null : new Date(from.getTime() + weeks * 7 * DAY_MS);
}

// ───────────────────────── food helpers ─────────────────────────

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function roundNutrients(n: Nutrients): Nutrients {
  return { kcal: Math.round(n.kcal), protein: round1(n.protein), carbs: round1(n.carbs), fat: round1(n.fat) };
}

/** Local foods matching all words of the query (name and brand), most used first. */
export function searchFoods(foods: Food[], query: string): Food[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return foods
    .filter((f) => {
      const hay = `${f.name} ${f.brand ?? ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || b.useCount - a.useCount || a.name.localeCompare(b.name));
}

export const MEALS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snacks' },
] as const;

/** Meal suggested for a new entry from the time of day. */
export function mealForTime(d: Date): FoodEntry['meal'] {
  const h = d.getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 17) return 'snack';
  return h < 21 ? 'dinner' : 'snack';
}
