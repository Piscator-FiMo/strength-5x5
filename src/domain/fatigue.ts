import type { Session } from '../types';
import { entryResult } from './progression';
import { sessionTonnage } from './metrics';
import { DAY_MS, daysBetween, weekKey, parseIsoDate } from './util';

export type ReadinessLevel = 'good' | 'caution' | 'fatigued';

export interface Readiness {
  score: number;
  level: ReadinessLevel;
  /** acute (7 d) : chronic (28 d, per week) tonnage ratio; null if < 3 weeks of data */
  acwr: number | null;
  /** share of lifts failed in the last 3 sessions */
  failRate: number;
  avgRpe: number | null;
  daysSinceLast: number | null;
  factors: string[];
}

function done(sessions: Session[]): Session[] {
  return sessions.filter((s) => s.status === 'done').sort((a, b) => a.date.localeCompare(b.date));
}

/** ACWR at a point in time. */
export function acwrAt(sessions: Session[], at: Date): number | null {
  const t = at.getTime();
  const list = done(sessions);
  if (!list.length || t - new Date(list[0].date).getTime() < 21 * DAY_MS) return null;
  let acute = 0;
  let chronic = 0;
  for (const s of list) {
    const age = t - new Date(s.date).getTime();
    if (age < 0) continue;
    const ton = sessionTonnage(s);
    if (age < 7 * DAY_MS) acute += ton;
    if (age < 28 * DAY_MS) chronic += ton;
  }
  const chronicWeekly = chronic / 4;
  return chronicWeekly > 0 ? acute / chronicWeekly : null;
}

export function readiness(sessions: Session[], now = new Date()): Readiness {
  const list = done(sessions);
  const factors: string[] = [];
  let score = 100;

  const acwr = acwrAt(list, now);
  if (acwr !== null) {
    if (acwr > 1.5) {
      score -= 25;
      factors.push(`Workload spike: this week is ${acwr.toFixed(2)}× your 4-week average`);
    } else if (acwr > 1.3) {
      score -= 12;
      factors.push(`Workload rising quickly (ACWR ${acwr.toFixed(2)})`);
    }
  }

  const recent = list.slice(-3);
  let lifts = 0;
  let fails = 0;
  for (const s of recent) {
    if (s.deload) continue;
    for (const e of s.entries) {
      const r = entryResult(e);
      if (r === 'skipped') continue;
      lifts += 1;
      if (r === 'fail') fails += 1;
    }
  }
  const failRate = lifts ? fails / lifts : 0;
  if (failRate > 0) {
    score -= Math.round(failRate * 40);
    if (failRate >= 0.3) factors.push(`${Math.round(failRate * 100)}% of lifts failed in the last ${recent.length} sessions`);
  }

  const rpes = recent.map((s) => s.rpe).filter((r): r is number => typeof r === 'number');
  const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
  if (avgRpe !== null) {
    if (avgRpe >= 9.5) {
      score -= 20;
      factors.push(`Sessions feel near-maximal (avg RPE ${avgRpe.toFixed(1)})`);
    } else if (avgRpe >= 8.5) {
      score -= 10;
      factors.push(`High perceived effort (avg RPE ${avgRpe.toFixed(1)})`);
    }
  }

  const last = list[list.length - 1];
  const daysSinceLast = last ? daysBetween(new Date(last.date), now) : null;
  if (daysSinceLast === 0) {
    score -= 15;
    factors.push('Already trained today');
  } else if (daysSinceLast === 1) {
    score -= 8;
    factors.push('Only one day since the last session (48 h recommended)');
  }

  score = Math.max(0, Math.min(100, score));
  const level: ReadinessLevel = score >= 75 ? 'good' : score >= 50 ? 'caution' : 'fatigued';
  return { score, level, acwr, failRate, avgRpe, daysSinceLast, factors };
}

export interface AcwrPoint {
  week: string;
  acwr: number | null;
}

/** ACWR evaluated at the end of each week that has data. */
export function weeklyAcwr(sessions: Session[]): AcwrPoint[] {
  const weeks = [...new Set(done(sessions).map((s) => weekKey(new Date(s.date))))].sort();
  return weeks.map((w) => {
    const end = parseIsoDate(w);
    end.setDate(end.getDate() + 7);
    return { week: w, acwr: acwrAt(sessions, new Date(end.getTime() - 1)) };
  });
}
