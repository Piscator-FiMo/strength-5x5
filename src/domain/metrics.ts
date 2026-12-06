import type { Session, SessionEntry } from '../types';
import { entryResult } from './progression';
import { weekKey } from './util';

/** Epley estimated 1RM. */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export function entryTonnage(e: SessionEntry): number {
  return e.reps.reduce<number>((sum, r) => sum + (r ?? 0) * e.weight, 0);
}

export function sessionTonnage(s: Session): number {
  return s.entries.reduce((sum, e) => sum + entryTonnage(e), 0);
}

export function entryBestE1rm(e: SessionEntry): number {
  return Math.max(0, ...e.reps.map((r) => e1rm(e.weight, r ?? 0)));
}

export interface WeeklyTonnage {
  week: string;
  tonnage: number;
  sessions: number;
  deload: boolean;
}

export function weeklyTonnage(sessions: Session[]): WeeklyTonnage[] {
  const map = new Map<string, WeeklyTonnage>();
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    const k = weekKey(new Date(s.date));
    const w = map.get(k) ?? { week: k, tonnage: 0, sessions: 0, deload: false };
    w.tonnage += sessionTonnage(s);
    w.sessions += 1;
    w.deload = w.deload || s.deload;
    map.set(k, w);
  }
  return [...map.values()].sort((a, b) => a.week.localeCompare(b.week));
}

export interface LiftSummary {
  exerciseId: string;
  sessions: number;
  successRate: number;
  /** heaviest weight where every set was completed */
  bestSuccessWeight: number;
  bestE1rm: number;
  tonnage: number;
}

export function liftSummary(exerciseId: string, sessions: Session[]): LiftSummary {
  let n = 0;
  let ok = 0;
  let best = 0;
  let bestE = 0;
  let tonnage = 0;
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    for (const e of s.entries) {
      if (e.exerciseId !== exerciseId) continue;
      const r = entryResult(e);
      if (r === 'skipped') continue;
      n += 1;
      tonnage += entryTonnage(e);
      bestE = Math.max(bestE, entryBestE1rm(e));
      if (r === 'success') {
        ok += 1;
        best = Math.max(best, e.weight);
      }
    }
  }
  return {
    exerciseId,
    sessions: n,
    successRate: n ? ok / n : 0,
    bestSuccessWeight: best,
    bestE1rm: bestE,
    tonnage,
  };
}
