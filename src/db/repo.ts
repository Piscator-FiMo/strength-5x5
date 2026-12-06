import type {
  Exercise,
  Food,
  FoodEntry,
  Meal,
  Nutrients,
  NutritionProfile,
  Program,
  Session,
  SessionEntry,
  Settings,
  WeighIn,
  WorkoutTemplate,
} from '../types';
import type { NextWorkout } from '../domain/recommendations';
import { generateDemoNutrition, generateDemoSessions } from '../domain/demo';
import { recipePer100, recipePortionG, roundNutrients, scale } from '../domain/nutrition';
import { isoDate, DAY_MS } from '../domain/util';
import { db } from './db';
import { DEFAULT_NUTRITION, DEFAULT_SETTINGS, SEED_EXERCISES, SEED_TEMPLATES, defaultProgram } from './seed';

export const uid = () => crypto.randomUUID();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// ---------- program & settings ----------
export async function saveProgram(p: Program) {
  await db.meta.put({ key: 'program', value: clone(p) });
}
export async function saveSettings(s: Settings) {
  await db.meta.put({ key: 'settings', value: clone(s) });
}

/**
 * Change some settings. The stored settings are read inside the same transaction, so two quick edits
 * can't overwrite each other (spreading the in-memory copy could, before liveQuery catches up).
 * Pass a function when the change depends on the current value, e.g. toggling a plate.
 */
export async function updateSettings(patch: Partial<Settings> | ((cur: Settings) => Partial<Settings>)) {
  await db.transaction('rw', db.meta, async () => {
    const cur: Settings = { ...DEFAULT_SETTINGS, ...((await db.meta.get('settings'))?.value as Settings | undefined) };
    const p = typeof patch === 'function' ? patch(cur) : patch;
    await db.meta.put({ key: 'settings', value: clone({ ...cur, ...p }) });
  });
}

// ---------- exercises & templates ----------
/** Change some fields of an exercise, read-modify-write in one transaction (see updateSettings). */
export async function updateExercise(id: string, patch: Partial<Exercise>) {
  await db.transaction('rw', db.exercises, async () => {
    const cur = await db.exercises.get(id);
    if (cur) await db.exercises.put(clone({ ...cur, ...patch }));
  });
}
export async function saveExercise(e: Exercise) {
  await db.exercises.put(clone(e));
}
export async function deleteExercise(id: string) {
  await db.exercises.delete(id);
}
export async function saveTemplate(t: WorkoutTemplate) {
  await db.templates.put(clone(t));
}
export async function deleteTemplate(id: string, program: Program) {
  await db.transaction('rw', db.templates, db.meta, async () => {
    await db.templates.delete(id);
    await saveProgram({ ...program, rotation: program.rotation.filter((r) => r !== id) });
  });
}

// ---------- sessions ----------
export async function startSession(plan: NextWorkout): Promise<string> {
  const now = Date.now();
  const s: Session = {
    id: uid(),
    date: new Date(now).toISOString(),
    templateId: plan.template.id,
    templateName: plan.template.name,
    status: 'active',
    deload: plan.deload,
    startedAt: now,
    entries: plan.items.map((it) => ({
      exerciseId: it.exerciseId,
      weight: it.weight,
      targetSets: it.sets,
      targetReps: it.reps,
      reps: Array(it.sets).fill(null),
      completedAt: Array(it.sets).fill(null),
    })),
  };
  await db.sessions.add(s);
  return s.id;
}

/**
 * StrongLifts-style tap cycle on a set: empty → target reps → target-1 … → 0 → empty.
 * In live mode, logging a set starts the rest timer (longer after a missed set).
 */
export async function tapSet(session: Session, ei: number, si: number, ex: Exercise | undefined, live: boolean) {
  const s = clone(session);
  const e = s.entries[ei];
  const cur = e.reps[si];
  const now = Date.now();
  if (cur === null) {
    e.reps[si] = e.targetReps;
    e.completedAt[si] = now;
  } else if (cur > 0) {
    e.reps[si] = cur - 1;
  } else {
    e.reps[si] = null;
    e.completedAt[si] = null;
  }

  if (live) {
    const val = e.reps[si];
    const at = e.completedAt[si];
    const allDone = s.entries.every((x) => x.reps.every((r) => r !== null));
    const isTimerSet = cur !== null && session.entries[ei].completedAt[si] === s.restStartedAt;
    if (val === null) {
      if (isTimerSet) clearRest(s);
    } else if (cur === null || isTimerSet) {
      if (allDone) clearRest(s);
      else {
        const success = val >= e.targetReps;
        const sec = success ? (ex?.restSecSuccess ?? 90) : (ex?.restSecFail ?? 300);
        s.restStartedAt = at!;
        s.restEndsAt = at! + sec * 1000;
      }
    }
  }
  await db.sessions.put(s);
}

function clearRest(s: Session) {
  delete s.restStartedAt;
  delete s.restEndsAt;
}

export async function updateEntry(session: Session, ei: number, patch: Partial<SessionEntry>) {
  const s = clone(session);
  Object.assign(s.entries[ei], patch);
  await db.sessions.put(s);
}

export async function updateSession(id: string, patch: Partial<Session>) {
  await db.sessions.update(id, clone(patch));
}

export async function adjustRest(session: Session, deltaSec: number | 'skip') {
  const s = clone(session);
  if (deltaSec === 'skip' || !s.restEndsAt) clearRest(s);
  else s.restEndsAt = Math.max(Date.now(), s.restEndsAt + deltaSec * 1000);
  await db.sessions.put(s);
}

export async function finishSession(session: Session, extra: Pick<Session, 'rpe' | 'bodyweight' | 'notes'>) {
  const s = clone(session);
  clearRest(s);
  Object.assign(s, extra, { status: 'done', finishedAt: Date.now() });
  await db.sessions.put(s);
}

export async function deleteSession(id: string) {
  await db.sessions.delete(id);
}

// ---------- nutrition ----------
export async function saveNutritionProfile(p: NutritionProfile) {
  await db.meta.put({ key: 'nutrition', value: clone(p) });
}

/** Change some profile fields. Reads the stored profile in the same transaction, so quick successive edits don't overwrite each other. */
export async function updateNutritionProfile(patch: Partial<NutritionProfile>) {
  await db.transaction('rw', db.meta, async () => {
    const cur = (await db.meta.get('nutrition'))?.value as NutritionProfile | undefined;
    await db.meta.put({ key: 'nutrition', value: clone({ ...DEFAULT_NUTRITION, ...cur, ...patch }) });
  });
}

/** Save a food; recipes that use it (directly or through other recipes) get their values recomputed. */
export async function saveFood(f: Food) {
  await db.transaction('rw', db.foods, async () => {
    await db.foods.put(clone(f));
    await refreshRecipes(f.id);
  });
}

/** Save a recipe with its per-100 g values and portion size computed from the current ingredients. */
export async function saveRecipe(f: Food) {
  await db.transaction('rw', db.foods, async () => {
    const byId = new Map((await db.foods.toArray()).map((x) => [x.id, x]));
    await db.foods.put(withRecipeValues(clone(f), byId));
    await refreshRecipes(f.id);
  });
}

function withRecipeValues(f: Food, byId: Map<string, Food>): Food {
  if (!f.recipe) return f;
  const ingredients = f.recipe.ingredients.filter((i) => i.foodId !== f.id);
  const recipe = { ...f.recipe, ingredients };
  return { ...f, recipe, per100: recipePer100(recipe, byId), servingG: recipePortionG(recipe, byId) };
}

async function refreshRecipes(changedId: string) {
  const all = await db.foods.toArray();
  const byId = new Map(all.map((x) => [x.id, x]));
  let changed = new Set([changedId]);
  // a few rounds cover recipes nested in recipes; the guard stops cycles
  for (let round = 0; round < 4 && changed.size; round++) {
    const next = new Set<string>();
    for (const f of byId.values()) {
      if (!f.recipe?.ingredients.some((i) => changed.has(i.foodId))) continue;
      const updated = withRecipeValues(f, byId);
      byId.set(f.id, updated);
      await db.foods.put(updated);
      next.add(f.id);
    }
    changed = next;
  }
}

export async function deleteFood(id: string) {
  await db.foods.delete(id);
}

export async function setFavorite(f: Food, favorite: boolean) {
  await db.foods.update(f.id, { favorite });
}

/** Keep an online (Open Food Facts) result locally; reuses the stored food with the same barcode. */
export async function ensureFood(f: Food): Promise<Food> {
  if (f.barcode) {
    const existing = await db.foods.where('barcode').equals(f.barcode).first();
    if (existing) return existing;
  }
  const existing = await db.foods.get(f.id);
  if (existing) return existing;
  await db.foods.add(clone(f));
  return f;
}

export async function findFoodByBarcode(code: string): Promise<Food | undefined> {
  return db.foods.where('barcode').equals(code).first();
}

export async function logFood(f: Food, grams: number, date: string, meal: Meal): Promise<string> {
  const id = uid();
  const now = Date.now();
  const e: FoodEntry = {
    id,
    date,
    meal,
    foodId: f.id,
    name: f.brand ? `${f.name} (${f.brand})` : f.name,
    grams,
    nutrients: scale(f.per100, grams),
    source: 'food',
    loggedAt: now,
  };
  await db.transaction('rw', db.foods, db.foodEntries, async () => {
    await db.foodEntries.add(e);
    await db.foods.update(f.id, { lastUsedAt: now, lastGrams: grams, useCount: (f.useCount ?? 0) + 1 });
  });
  return id;
}

export async function addQuickEntry(date: string, meal: Meal, name: string, nutrients: Nutrients): Promise<string> {
  const id = uid();
  await db.foodEntries.add({ id, date, meal, name: name.trim() || 'Quick add', nutrients: roundNutrients(nutrients), source: 'quick', loggedAt: Date.now() });
  return id;
}

/** Change the amount of a logged food; nutrients scale from the entry's own snapshot (stored unrounded, so edits don't drift). */
export async function setEntryGrams(e: FoodEntry, grams: number) {
  if (!e.grams || grams <= 0) return;
  const f = grams / e.grams;
  const n = e.nutrients;
  await db.foodEntries.update(e.id, {
    grams,
    nutrients: { kcal: n.kcal * f, protein: n.protein * f, carbs: n.carbs * f, fat: n.fat * f },
  });
}

export async function updateFoodEntry(id: string, patch: Partial<FoodEntry>) {
  await db.foodEntries.update(id, clone(patch));
}

export async function deleteFoodEntry(id: string) {
  await db.foodEntries.delete(id);
}

/** Copy all entries of one meal to another day (e.g. "same breakfast as yesterday"). */
export async function copyMeal(fromDate: string, meal: Meal, toDate: string): Promise<number> {
  const src = (await db.foodEntries.where('date').equals(fromDate).toArray()).filter((e) => e.meal === meal);
  const now = Date.now();
  await db.foodEntries.bulkAdd(src.map((e, i) => ({ ...e, id: uid(), date: toDate, loggedAt: now + i })));
  return src.length;
}

/** One weigh-in per day; null removes it. */
export async function saveWeighIn(date: string, kg: number | null) {
  if (kg === null || !(kg > 0)) await db.weighIns.delete(date);
  else await db.weighIns.put({ id: date, date, kg });
}

// ---------- backup ----------
export interface Backup {
  app: 'strength-5x5';
  /** 1: training only, 2: + nutrition */
  version: 1 | 2;
  exportedAt: string;
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  sessions: Session[];
  program: Program;
  settings: Settings;
  foods?: Food[];
  foodEntries?: FoodEntry[];
  weighIns?: WeighIn[];
  nutrition?: NutritionProfile;
}

const ALL_TABLES = () => [db.exercises, db.templates, db.sessions, db.meta, db.foods, db.foodEntries, db.weighIns];

export async function exportData(): Promise<Backup> {
  const [exercises, templates, sessions, program, settings, foods, foodEntries, weighIns, nutrition] = await Promise.all([
    db.exercises.toArray(),
    db.templates.toArray(),
    db.sessions.toArray(),
    db.meta.get('program'),
    db.meta.get('settings'),
    db.foods.toArray(),
    db.foodEntries.toArray(),
    db.weighIns.toArray(),
    db.meta.get('nutrition'),
  ]);
  return {
    app: 'strength-5x5',
    version: 2,
    exportedAt: new Date().toISOString(),
    exercises,
    templates,
    sessions,
    program: (program?.value as Program) ?? defaultProgram(),
    settings: (settings?.value as Settings) ?? DEFAULT_SETTINGS,
    foods,
    foodEntries,
    weighIns,
    nutrition: (nutrition?.value as NutritionProfile) ?? DEFAULT_NUTRITION,
  };
}

/**
 * Restore a backup. A version 1 file (from before nutrition tracking) has no food data,
 * so the current food log, foods and weigh-ins are kept in that case.
 */
export async function importData(data: unknown) {
  const b = data as Backup;
  if (!b || b.app !== 'strength-5x5' || !Array.isArray(b.sessions) || !Array.isArray(b.exercises)) {
    throw new Error('Not a valid Strength 5x5 backup file');
  }
  const hasNutrition = Array.isArray(b.foods) || Array.isArray(b.foodEntries) || Array.isArray(b.weighIns);
  await db.transaction('rw', ALL_TABLES(), async () => {
    await Promise.all([db.exercises.clear(), db.templates.clear(), db.sessions.clear()]);
    await db.exercises.bulkAdd(b.exercises);
    await db.templates.bulkAdd(b.templates ?? []);
    await db.sessions.bulkAdd(b.sessions);
    await saveProgram(b.program ?? defaultProgram());
    await saveSettings(b.settings ?? DEFAULT_SETTINGS);
    if (hasNutrition) {
      await Promise.all([db.foods.clear(), db.foodEntries.clear(), db.weighIns.clear()]);
      await db.foods.bulkAdd(b.foods ?? []);
      await db.foodEntries.bulkAdd(b.foodEntries ?? []);
      await db.weighIns.bulkAdd(b.weighIns ?? []);
      await saveNutritionProfile(b.nutrition ?? DEFAULT_NUTRITION);
    }
  });
}

export async function resetAll() {
  await db.transaction('rw', ALL_TABLES(), async () => {
    await Promise.all(ALL_TABLES().map((t) => t.clear()));
    await db.exercises.bulkAdd(SEED_EXERCISES);
    await db.templates.bulkAdd(SEED_TEMPLATES);
    await saveProgram(defaultProgram());
    await saveSettings(DEFAULT_SETTINGS);
  });
}

/** Replace history with ~10 simulated weeks, using current exercises/templates. */
export async function loadDemoData(exercises: Exercise[], templates: WorkoutTemplate[], program: Program) {
  const weeks = 10;
  const p: Program = { ...program, mesoStart: isoDate(new Date(Date.now() - weeks * 7 * DAY_MS)) };
  const demo = generateDemoSessions(exercises, templates, p, weeks, new Date(), Date.now() % 100000);
  await db.transaction('rw', [db.sessions, db.meta, db.foods, db.foodEntries, db.weighIns], async () => {
    await db.sessions.clear();
    await db.sessions.bulkAdd(demo);
    await saveProgram(p);
    // demo food log + weigh-ins only if nothing real is logged yet
    if ((await db.foodEntries.count()) === 0 && (await db.weighIns.count()) === 0) {
      const n = generateDemoNutrition(weeks, new Date(), Date.now() % 100000);
      await db.foods.bulkPut(n.foods);
      await db.foodEntries.bulkAdd(n.entries);
      await db.weighIns.bulkAdd(n.weighIns);
      // workout bodyweights follow the same simulated weight curve, so both sources agree
      const kgByDay = new Map(n.weighIns.map((w) => [w.date, w.kg]));
      await db.sessions.bulkPut(
        demo.map((s) => {
          if (s.bodyweight === undefined) return s;
          const { bodyweight: _drop, ...rest } = s;
          const kg = kgByDay.get(isoDate(new Date(s.date)));
          return kg === undefined ? rest : { ...rest, bodyweight: kg };
        }),
      );
    }
  });
}
