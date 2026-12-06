import { computed, shallowRef, type ShallowRef } from 'vue';
import { liveQuery } from 'dexie';
import type { Exercise, Food, FoodEntry, NutritionProfile, Program, Session, Settings, WeighIn, WorkoutTemplate } from '../types';
import { db } from './db';
import { DEFAULT_NUTRITION, DEFAULT_SETTINGS, SEED_EXERCISES, defaultProgram } from './seed';
import { isoDate, DAY_MS } from '../domain/util';

/**
 * App-wide reactive mirror of IndexedDB. Every write goes to Dexie; liveQuery pushes
 * the new state here, so all views stay in sync and the active session survives reloads.
 */
function live<T>(query: () => Promise<T>, initial: T, onFirst: () => void): ShallowRef<T> {
  const r = shallowRef(initial) as ShallowRef<T>;
  let first = true;
  liveQuery(query).subscribe({
    next: (v) => {
      r.value = v;
      if (first) {
        first = false;
        onFirst();
      }
    },
    error: (e) => console.error('liveQuery failed', e),
  });
  return r;
}

let pending = 9;
const loaded = shallowRef(false);
const done = () => {
  pending -= 1;
  if (pending === 0) loaded.value = true;
};

/** Seeded lifts in their classic order first, custom ones after (by name). */
const SEED_ORDER = SEED_EXERCISES.map((e) => e.id);
const rank = (e: Exercise) => (SEED_ORDER.includes(e.id) ? SEED_ORDER.indexOf(e.id) : SEED_ORDER.length);
export const exercises = live(
  async () => (await db.exercises.toArray()).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
  [] as Exercise[],
  done,
);
export const templates = live(() => db.templates.orderBy('order').toArray(), [] as WorkoutTemplate[], done);
export const sessions = live(() => db.sessions.orderBy('date').toArray(), [] as Session[], done);
const programRow = live(() => db.meta.get('program'), undefined, done);
const settingsRow = live(() => db.meta.get('settings'), undefined, done);
export const foods = live(() => db.foods.toArray(), [] as Food[], done);
/** Food log of roughly the last 6 months (enough for every view; older entries stay in the DB and backups). */
export const foodEntries = live(
  () => db.foodEntries.where('date').aboveOrEqual(isoDate(new Date(Date.now() - 180 * DAY_MS))).sortBy('date'),
  [] as FoodEntry[],
  done,
);
export const weighIns = live(() => db.weighIns.orderBy('date').toArray(), [] as WeighIn[], done);
const nutritionRow = live(() => db.meta.get('nutrition'), undefined, done);

export const program = computed<Program>(() => (programRow.value?.value as Program | undefined) ?? defaultProgram());
export const settings = computed<Settings>(() => ({ ...DEFAULT_SETTINGS, ...((settingsRow.value?.value as Settings | undefined) ?? {}) }));
export const nutritionProfile = computed<NutritionProfile>(() => ({
  ...DEFAULT_NUTRITION,
  ...((nutritionRow.value?.value as NutritionProfile | undefined) ?? {}),
}));
export const isLoaded = loaded;

export const doneSessions = computed(() => sessions.value.filter((s) => s.status === 'done'));
export const activeSession = computed(() => sessions.value.find((s) => s.status === 'active'));
export const exerciseById = computed(() => new Map(exercises.value.map((e) => [e.id, e])));

export function exerciseName(id: string): string {
  return exerciseById.value.get(id)?.name ?? id;
}

export const foodById = computed(() => new Map(foods.value.map((f) => [f.id, f])));
