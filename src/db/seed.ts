import type { Exercise, NutritionProfile, Program, Settings, WorkoutTemplate } from '../types';
import { DEFAULT_PLATES } from '../domain/plates';
import { isoDate } from '../domain/util';

const base = { deloadPct: 0.1, barWeight: 20, restSecSuccess: 90, restSecFail: 300 };

export const SEED_EXERCISES: Exercise[] = [
  { ...base, id: 'squat', name: 'Squat', category: 'squat', increment: 2.5, startWeight: 40, restSecSuccess: 180 },
  { ...base, id: 'bench', name: 'Bench Press', category: 'press', increment: 2.5, startWeight: 30 },
  { ...base, id: 'ohp', name: 'Overhead Press', category: 'press', increment: 2.5, startWeight: 25 },
  { ...base, id: 'row', name: 'Barbell Row', category: 'pull', increment: 2.5, startWeight: 30 },
  { ...base, id: 'deadlift', name: 'Deadlift', category: 'hinge', increment: 5, startWeight: 50, restSecSuccess: 180 },
  { ...base, id: 'power-clean', name: 'Power Clean', category: 'hinge', increment: 2.5, startWeight: 30 },
  { ...base, id: 'front-squat', name: 'Front Squat', category: 'squat', increment: 2.5, startWeight: 30, restSecSuccess: 180 },
];

export const SEED_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'workout-a',
    name: 'Workout A',
    order: 0,
    exercises: [
      { exerciseId: 'squat', sets: 5, reps: 5 },
      { exerciseId: 'bench', sets: 5, reps: 5 },
      { exerciseId: 'row', sets: 5, reps: 5 },
    ],
  },
  {
    id: 'workout-b',
    name: 'Workout B',
    order: 1,
    exercises: [
      { exerciseId: 'squat', sets: 5, reps: 5 },
      { exerciseId: 'ohp', sets: 5, reps: 5 },
      { exerciseId: 'deadlift', sets: 1, reps: 5 },
    ],
  },
];

export function defaultProgram(now = new Date()): Program {
  return {
    rotation: ['workout-a', 'workout-b'],
    mesoWeeks: 6,
    mesoDeloadPct: 0.1,
    mesoStart: isoDate(now),
    deloadEnabled: true,
  };
}

export const DEFAULT_SETTINGS: Settings = { sound: true, countdownBeeps: true, plates: DEFAULT_PLATES };

export const DEFAULT_NUTRITION: NutritionProfile = {
  activity: 1.55,
  ratePerWeekKg: 0.5,
  targetMode: 'adaptive',
  proteinPerKg: 2,
  fatPct: 0.25,
};
