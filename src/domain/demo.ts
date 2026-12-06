import type { Exercise, Food, FoodEntry, Program, Session, WeighIn, WorkoutTemplate } from '../types';
import { planWorkout, nextTemplate } from './recommendations';
import { DAY_MS, isoDate } from './util';
import { KCAL_PER_KG, roundNutrients, scale } from './nutrition';

/** Deterministic PRNG so demo data is reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Simulate `weeks` of Mon/Wed/Fri training following the app's own recommendations.
 * Each lift has a hidden "capacity" that grows slowly; sets above it may fail.
 */
export function generateDemoSessions(
  exercises: Exercise[],
  templates: WorkoutTemplate[],
  program: Program,
  weeks = 10,
  end = new Date(),
  seed = 42,
): Session[] {
  const rand = mulberry32(seed);
  const capacity = new Map(exercises.map((e) => [e.id, e.startWeight * 1.6]));
  const sessions: Session[] = [];
  const start = new Date(end.getTime() - weeks * 7 * DAY_MS);
  start.setHours(18, 0, 0, 0);
  // align to Monday
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));

  for (let d = new Date(start); d < end; d = new Date(d.getTime() + DAY_MS)) {
    const dow = d.getDay();
    if (![1, 3, 5].includes(dow)) continue;
    if (rand() < 0.07) continue; // missed session
    const tmpl = nextTemplate(program, templates, sessions);
    if (!tmpl) break;
    const plan = planWorkout(tmpl, { exercises, templates, program, sessions, now: d });
    const startedAt = d.getTime();
    const s: Session = {
      id: `demo-${startedAt}`,
      date: d.toISOString(),
      templateId: tmpl.id,
      templateName: tmpl.name,
      status: 'done',
      deload: plan.deload,
      startedAt,
      finishedAt: startedAt + 55 * 60_000,
      rpe: 7,
      entries: plan.items.map((it) => {
        const cap = capacity.get(it.exerciseId)!;
        const reps = Array.from({ length: it.sets }, (_, i) => {
          const fatigue = 1 + i * 0.012;
          const effective = it.weight * fatigue * (0.97 + rand() * 0.06);
          if (effective <= cap) return it.reps;
          const over = (effective - cap) / cap;
          return Math.max(0, it.reps - Math.ceil(over * 30));
        });
        capacity.set(it.exerciseId, cap * (1 + 0.006 + rand() * 0.004));
        return {
          exerciseId: it.exerciseId,
          weight: it.weight,
          targetSets: it.sets,
          targetReps: it.reps,
          reps,
          completedAt: reps.map((_, i) => startedAt + (i + 1) * 180_000),
        };
      }),
    };
    const failed = s.entries.some((e) => e.reps.some((r) => (r ?? 0) < e.targetReps));
    s.rpe = s.deload ? 6 : failed ? 9 : 7 + Math.round(rand() * 2 * 2) / 2;
    // log bodyweight about once a week, slowly increasing (typical while gaining strength)
    if (dow === 1) s.bodyweight = Math.round((80 + sessions.length * 0.04 + (rand() - 0.5)) * 10) / 10;
    sessions.push(s);
  }
  return sessions;
}

const DEMO_FOODS: Food[] = [
  { id: 'demo-oats', name: 'Rolled oats', per100: { kcal: 372, protein: 13.5, carbs: 58.7, fat: 7 }, source: 'custom', useCount: 0 },
  { id: 'demo-skyr', name: 'Skyr', per100: { kcal: 63, protein: 11, carbs: 4, fat: 0.2 }, source: 'custom', servingG: 150, useCount: 0 },
  { id: 'demo-chicken', name: 'Chicken breast', per100: { kcal: 110, protein: 23, carbs: 0, fat: 1.5 }, source: 'custom', useCount: 0 },
  { id: 'demo-rice', name: 'Basmati rice (dry)', per100: { kcal: 351, protein: 8, carbs: 77, fat: 0.6 }, source: 'custom', useCount: 0 },
  { id: 'demo-banana', name: 'Banana', per100: { kcal: 93, protein: 1.1, carbs: 20, fat: 0.3 }, source: 'custom', servingG: 120, useCount: 0 },
  { id: 'demo-bolognese', name: 'Pasta bolognese', per100: { kcal: 165, protein: 9, carbs: 21, fat: 4.8 }, source: 'custom', servingG: 450, useCount: 0 },
];

/**
 * Simulate a calorie deficit: ~2300 kcal/day logged against a hidden maintenance of ~2850,
 * so the weight trend drops about 0.5 kg/week. Some days are not logged or not weighed.
 */
export function generateDemoNutrition(weeks = 10, end = new Date(), seed = 7): { foods: Food[]; entries: FoodEntry[]; weighIns: WeighIn[] } {
  const rand = mulberry32(seed);
  const tdee = 2850;
  const days = weeks * 7;
  const entries: FoodEntry[] = [];
  const weighIns: WeighIn[] = [];
  const byId = new Map(DEMO_FOODS.map((f) => [f.id, f]));
  let kg = 86;
  const startDay = new Date(end.getFullYear(), end.getMonth(), end.getDate() - days);
  for (let i = 0; i < days; i++) {
    const d = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
    const date = isoDate(d);
    const plan: [FoodEntry['meal'], string, number][] = [
      ['breakfast', 'demo-oats', 80 + Math.round(rand() * 30)],
      ['breakfast', 'demo-skyr', 150],
      ['lunch', 'demo-chicken', 220 + Math.round(rand() * 80)],
      ['lunch', 'demo-rice', 100 + Math.round(rand() * 30)],
      ['dinner', 'demo-bolognese', 550 + Math.round(rand() * 200)],
    ];
    if (rand() < 0.6) plan.push(['snack', 'demo-banana', 120]);
    let eaten = 0;
    plan.forEach(([meal, foodId, grams], j) => {
      const f = byId.get(foodId)!;
      const nutrients = roundNutrients(scale(f.per100, grams));
      eaten += nutrients.kcal;
      entries.push({ id: `demo-${date}-${j}`, date, meal, foodId, name: f.name, grams, nutrients, source: 'food', loggedAt: d.getTime() + (8 + j * 3) * 3600_000 });
    });
    // forgotten days: the person still ate, but nothing was logged
    if (rand() < 0.1) entries.splice(entries.length - plan.length, plan.length);
    kg += (eaten - tdee) / KCAL_PER_KG;
    if (rand() < 0.8) weighIns.push({ id: date, date, kg: Math.round((kg + (rand() - 0.5) * 1.2) * 10) / 10 });
  }
  const now = end.getTime();
  const foods = DEMO_FOODS.map((f) => ({ ...f, lastUsedAt: now - DAY_MS, lastGrams: f.servingG, useCount: days }));
  return { foods, entries, weighIns };
}
