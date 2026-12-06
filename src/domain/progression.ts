import type { EntryResult, Exercise, Session, SessionEntry } from '../types';
import { roundTo } from './util';

export const FAILS_BEFORE_DELOAD = 3;

export function entryResult(e: SessionEntry): EntryResult {
  if (e.reps.every((r) => r === null)) return 'skipped';
  return e.reps.every((r) => r !== null && r >= e.targetReps) ? 'success' : 'fail';
}

export interface LiftPoint {
  date: string;
  sessionId: string;
  weight: number;
  result: EntryResult;
  deload: boolean;
  /** next working weight decided after this session */
  next: number;
  /** a failure-triggered deload happened after this session */
  resetAfter: boolean;
}

export interface LiftState {
  exerciseId: string;
  workingWeight: number;
  failStreak: number;
  /** count of failure-triggered deloads (resets) */
  resets: number;
  resetDates: string[];
  lastDate?: string;
  lastResult?: EntryResult;
  reason: string;
  history: LiftPoint[];
}

export function deloadWeight(weight: number, pct: number, bar: number, step = 2.5): number {
  const reduced = roundTo(weight * (1 - pct), step);
  return Math.max(bar, Math.min(reduced, weight - step));
}

/**
 * StrongLifts progression:
 *  - every set hit → add increment
 *  - any miss → repeat weight
 *  - 3 failed sessions in a row → deload by deloadPct
 * Progression is based on the weight actually lifted, so manual overrides carry forward.
 * Planned mesocycle deload sessions are recorded but don't change the working weight.
 */
export function computeLiftState(exercise: Exercise, sessions: Session[]): LiftState {
  const state: LiftState = {
    exerciseId: exercise.id,
    workingWeight: exercise.startWeight,
    failStreak: 0,
    resets: 0,
    resetDates: [],
    reason: 'Starting weight',
    history: [],
  };
  const done = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const s of done) {
    for (const e of s.entries) {
      if (e.exerciseId !== exercise.id) continue;
      const result = entryResult(e);
      if (result === 'skipped') continue;
      let resetAfter = false;
      if (s.deload) {
        state.reason = 'Back to working weight after deload';
      } else if (result === 'success') {
        state.workingWeight = e.weight + exercise.increment;
        state.failStreak = 0;
        state.reason = `All sets completed at ${e.weight} kg → +${exercise.increment} kg`;
      } else {
        state.failStreak += 1;
        if (state.failStreak >= FAILS_BEFORE_DELOAD) {
          state.workingWeight = deloadWeight(e.weight, exercise.deloadPct, exercise.barWeight);
          state.failStreak = 0;
          state.resets += 1;
          state.resetDates.push(s.date);
          resetAfter = true;
          state.reason = `${FAILS_BEFORE_DELOAD} failed sessions in a row → deload ${Math.round(exercise.deloadPct * 100)}%`;
        } else {
          state.workingWeight = e.weight;
          state.reason = `Missed reps at ${e.weight} kg → repeat (fail ${state.failStreak}/${FAILS_BEFORE_DELOAD})`;
        }
      }
      state.lastDate = s.date;
      state.lastResult = result;
      state.history.push({
        date: s.date,
        sessionId: s.id,
        weight: e.weight,
        result,
        deload: s.deload,
        next: state.workingWeight,
        resetAfter,
      });
    }
  }
  return state;
}

export function computeAllLiftStates(exercises: Exercise[], sessions: Session[]): Record<string, LiftState> {
  const out: Record<string, LiftState> = {};
  for (const ex of exercises) out[ex.id] = computeLiftState(ex, sessions);
  return out;
}
