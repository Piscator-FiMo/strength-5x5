export type Category = 'squat' | 'press' | 'pull' | 'hinge' | 'other';

export interface Exercise {
  id: string;
  name: string;
  category: Category;
  /** kg added after a successful session */
  increment: number;
  /** fraction removed after 3 failed sessions in a row, e.g. 0.1 */
  deloadPct: number;
  barWeight: number;
  startWeight: number;
  restSecSuccess: number;
  restSecFail: number;
  /** optional target working weight */
  goalWeight?: number;
}

export interface TemplateExercise {
  exerciseId: string;
  sets: number;
  reps: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  order: number;
  exercises: TemplateExercise[];
}

export interface Program {
  /** template ids, alternated in order (A, B, A, B …) */
  rotation: string[];
  /** mesocycle length in weeks, last week is a deload week */
  mesoWeeks: number;
  /** weight reduction during deload week, e.g. 0.1 */
  mesoDeloadPct: number;
  /** ISO date (yyyy-mm-dd) the current mesocycle series started */
  mesoStart: string;
  deloadEnabled: boolean;
}

export interface Settings {
  sound: boolean;
  /** 3-2-1 beeps before the rest ends */
  countdownBeeps?: boolean;
  plates: number[];
  /** selects the strength-standard table */
  sex?: 'male' | 'female';
  /** fallback bodyweight when none is logged with a session */
  bodyweight?: number;
}

export interface SessionEntry {
  exerciseId: string;
  weight: number;
  targetSets: number;
  targetReps: number;
  /** reps achieved per set; null = not yet attempted */
  reps: (number | null)[];
  /** epoch ms when each set was first logged */
  completedAt: (number | null)[];
}

export interface Session {
  id: string;
  /** ISO timestamp of the session start */
  date: string;
  templateId: string;
  templateName: string;
  status: 'active' | 'done';
  /** planned mesocycle deload session — does not affect progression */
  deload: boolean;
  entries: SessionEntry[];
  startedAt: number;
  finishedAt?: number;
  rpe?: number;
  bodyweight?: number;
  notes?: string;
  /** rest timer, persisted so it survives the app being killed */
  restStartedAt?: number;
  restEndsAt?: number;
}

export type EntryResult = 'success' | 'fail' | 'skipped';

// ───────────────────────── nutrition ─────────────────────────

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface RecipeIngredient {
  foodId: string;
  grams: number;
}

export interface Recipe {
  ingredients: RecipeIngredient[];
  /** weight of the finished dish (weigh the pot); defaults to the sum of raw ingredient grams */
  cookedWeightG?: number;
  /** number of portions the dish is split into */
  portions?: number;
}

export interface Food {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  /** nutrients per 100 g */
  per100: Nutrients;
  /** grams in one serving (package serving, or one recipe portion) */
  servingG?: number;
  source: 'off' | 'custom' | 'recipe';
  recipe?: Recipe;
  favorite?: boolean;
  lastUsedAt?: number;
  lastGrams?: number;
  useCount: number;
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface FoodEntry {
  id: string;
  /** local day, yyyy-mm-dd */
  date: string;
  meal: Meal;
  foodId?: string;
  name: string;
  grams?: number;
  /** snapshot of the nutrients eaten, so later food edits don't rewrite history */
  nutrients: Nutrients;
  /** 'photo' reserved for a future photo estimate */
  source: 'food' | 'quick' | 'photo';
  loggedAt: number;
}

export interface WeighIn {
  id: string;
  /** local day, yyyy-mm-dd (one weigh-in per day) */
  date: string;
  kg: number;
}

export interface NutritionProfile {
  heightCm?: number;
  birthYear?: number;
  /** activity multiplier for the formula estimate, 1.2 (sedentary) … 1.725 (very active) */
  activity: number;
  goalWeightKg?: number;
  /** planned weight loss in kg per week (0 = maintain) */
  ratePerWeekKg: number;
  targetMode: 'adaptive' | 'manual';
  manualKcal?: number;
  proteinPerKg: number;
  /** share of calories from fat, e.g. 0.25 */
  fatPct: number;
}
