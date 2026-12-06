import Dexie, { type Table } from 'dexie';
import type { Exercise, Food, FoodEntry, NutritionProfile, Program, Session, Settings, WeighIn, WorkoutTemplate } from '../types';
import { DEFAULT_SETTINGS, SEED_EXERCISES, SEED_TEMPLATES, defaultProgram } from './seed';

export type MetaRow =
  | { key: 'program'; value: Program }
  | { key: 'settings'; value: Settings }
  | { key: 'nutrition'; value: NutritionProfile };

class AppDB extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<WorkoutTemplate, string>;
  sessions!: Table<Session, string>;
  meta!: Table<MetaRow, string>;
  foods!: Table<Food, string>;
  foodEntries!: Table<FoodEntry, string>;
  weighIns!: Table<WeighIn, string>;

  constructor() {
    super('strength-5x5');
    this.version(1).stores({
      exercises: 'id',
      templates: 'id, order',
      sessions: 'id, date, status',
      meta: 'key',
    });
    // v2: nutrition tracking (new tables only, v1 data is untouched)
    this.version(2).stores({
      foods: 'id, barcode, lastUsedAt',
      foodEntries: 'id, date',
      weighIns: 'id, date',
    });
    this.on('populate', async (tx) => {
      await tx.table('exercises').bulkAdd(SEED_EXERCISES);
      await tx.table('templates').bulkAdd(SEED_TEMPLATES);
      await tx.table('meta').bulkAdd([
        { key: 'program', value: defaultProgram() },
        { key: 'settings', value: DEFAULT_SETTINGS },
      ]);
    });
  }
}

export const db = new AppDB();
