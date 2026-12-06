import { describe, expect, it } from 'vitest';
import type { Session, SessionEntry } from '../types';
import { SEED_EXERCISES, SEED_TEMPLATES, defaultProgram } from '../db/seed';
import { computeLiftState } from './progression';
import { generateDemoSessions } from './demo';
import {
  achievementsForSession,
  adherence,
  currentBodyweight,
  lifetime,
  liftBests,
  milestones,
  personalRecords,
  progressRate,
  progressSinceStart,
  projectDate,
  projectionLine,
  strengthLevel,
  strengthTotal,
  tonnageComparison,
  trainingDays,
  weeklyStreak,
} from './stats';
import { DAY_MS, isoDate } from './util';

const squat = SEED_EXERCISES.find((e) => e.id === 'squat')!;
const T0 = new Date(2026, 0, 5, 18).getTime(); // Monday
const ok = [5, 5, 5, 5, 5];
const miss = [5, 5, 5, 4, 3];

function entry(exerciseId: string, weight: number, reps: (number | null)[]): SessionEntry {
  return { exerciseId, weight, targetSets: reps.length, targetReps: 5, reps, completedAt: reps.map(() => null) };
}
let n = 0;
function session(day: number, entries: SessionEntry[], extra: Partial<Session> = {}): Session {
  const t = T0 + day * DAY_MS;
  return { id: `s${n++}`, date: new Date(t).toISOString(), templateId: 'a', templateName: 'A', status: 'done', deload: false, entries, startedAt: t, ...extra };
}
/** Linear squat progression: 3 sessions/week, +2.5 kg each. */
function linear(count: number, start = 60) {
  return Array.from({ length: count }, (_, i) => session(Math.floor(i / 3) * 7 + (i % 3) * 2, [entry('squat', start + i * 2.5, ok)]));
}

describe('progress & projection', () => {
  it('computes since-start and rate for linear progression', () => {
    const s = linear(12);
    const st = computeLiftState(squat, s);
    const since = progressSinceStart(st)!;
    expect(since.first).toBe(60);
    expect(since.current).toBe(60 + 11 * 2.5);
    expect(since.deltaPct).toBeCloseTo(27.5 / 60);
    // 3 sessions per week × 2.5 kg = 7.5 kg/week
    expect(progressRate(st.history)!).toBeCloseTo(7.5, 0);
  });

  it('needs enough data for a rate', () => {
    expect(progressRate(computeLiftState(squat, linear(2)).history)).toBeNull();
    expect(progressSinceStart(computeLiftState(squat, []))).toBeNull();
  });

  it('projects dates and lines', () => {
    const from = new Date(T0);
    expect(projectDate(100, 5, 120, from)!.getTime()).toBe(T0 + 4 * 7 * DAY_MS);
    expect(projectDate(100, 0, 120, from)).toBeNull();
    expect(projectDate(100, -1, 120, from)).toBeNull();
    expect(projectDate(130, 5, 120, from)).toBe(from);
    const line = projectionLine(from, 100, 5, 110)!;
    expect(line[1]).toEqual([T0 + 2 * 7 * DAY_MS, 110]);
    expect(projectionLine(from, 100, 5)![1][1]).toBe(130); // 6 weeks default
    expect(projectionLine(from, 100, null)).toBeNull();
  });
});

describe('total & records', () => {
  it('strength total is monotonic and flags completeness', () => {
    const s = [
      session(0, [entry('squat', 100, ok), entry('bench', 60, ok)]),
      session(2, [entry('deadlift', 120, [5])]),
      session(4, [entry('squat', 80, ok)], { deload: true }),
    ];
    const t = strengthTotal(s);
    expect(t).toHaveLength(3);
    expect(t[0].complete).toBe(false);
    expect(t[1].complete).toBe(true);
    expect(t[2].total).toBe(t[1].total);
    for (let i = 1; i < t.length; i++) expect(t[i].total).toBeGreaterThanOrEqual(t[i - 1].total);
  });

  it('detects weight PRs after a baseline, and e1RM PRs on failed heavier attempts', () => {
    const s = [
      session(0, [entry('squat', 100, ok)]),
      session(2, [entry('squat', 102.5, ok)]),
      session(4, [entry('squat', 105, [5, 5, 5, 5, 4])]), // fail but higher e1RM
      session(6, [entry('squat', 100, ok)]), // nothing new
    ];
    const prs = personalRecords(s);
    expect(prs.map((p) => [p.kind, p.value, p.previous])).toEqual([
      ['weight', 102.5, 100],
      ['e1rm', 122.5, 119.6],
    ]);
  });

  it('does not report a PR when a lift starts with a failed session', () => {
    const s = [session(0, [entry('squat', 100, miss)]), session(2, [entry('squat', 100, ok)])];
    expect(personalRecords(s).filter((p) => p.kind === 'weight')).toEqual([]);
    expect(liftBests(s, 'squat').bestWeight).toBe(100);
  });
});

describe('milestones & achievements', () => {
  it('awards plate and bodyweight milestones with dates', () => {
    const s = [
      session(0, [entry('squat', 57.5, ok)], { bodyweight: 80 }),
      session(2, [entry('squat', 60, ok)]),
      session(4, [entry('squat', 80, miss)]),
      session(6, [entry('squat', 80, ok)]),
    ];
    const ms = milestones({ sessions: s, exercises: SEED_EXERCISES });
    const one = ms.find((m) => m.id === 'plates-squat-60')!;
    expect(one.earnedAt).toBe(s[1].date);
    const two = ms.find((m) => m.id === 'plates-squat-100')!;
    expect(two.earnedAt).toBeUndefined();
    expect(two.progress).toBeCloseTo(0.8);
    expect(ms.find((m) => m.id === 'plates-squat-140')).toBeUndefined(); // only the next locked one
    expect(ms.find((m) => m.id === 'bw-squat-1')!.sessionId).toBe(s[3].id);
    expect(ms.find((m) => m.id === 'sessions-1')!.earnedAt).toBe(s[0].date);
    expect(ms.find((m) => m.id === 'sessions-10')!.progress).toBeCloseTo(0.4);
  });

  it('skips bodyweight milestones without any bodyweight', () => {
    const ms = milestones({ sessions: [session(0, [entry('squat', 100, ok)])], exercises: SEED_EXERCISES });
    expect(ms.some((m) => m.kind === 'bodyweight')).toBe(false);
    const withFallback = milestones({ sessions: [session(0, [entry('squat', 100, ok)])], exercises: SEED_EXERCISES, settings: { bodyweight: 90 } });
    expect(withFallback.find((m) => m.id === 'bw-squat-1')!.earnedAt).toBeDefined();
  });

  it('collects achievements for a session including a completed week', () => {
    const s = [
      session(0, [entry('squat', 60, ok)]),
      session(2, [entry('squat', 62.5, ok)]),
      session(4, [entry('squat', 65, ok)]),
    ];
    const a = achievementsForSession(s[2].id, { sessions: s, exercises: SEED_EXERCISES });
    expect(a.prs).toHaveLength(1);
    expect(a.streak).toBe(1);
    const first = achievementsForSession(s[0].id, { sessions: s, exercises: SEED_EXERCISES });
    expect(first.milestones.map((m) => m.id)).toContain('sessions-1');
    expect(first.milestones.map((m) => m.id)).toContain('plates-squat-60');
    expect(first.streak).toBeUndefined();
  });
});

describe('consistency & lifetime', () => {
  it('counts weekly streaks without breaking on the current week', () => {
    const s = [...linear(9)]; // 3 full weeks
    const wk4Mon = new Date(T0 + 21 * DAY_MS);
    expect(weeklyStreak(s, wk4Mon)).toMatchObject({ current: 3, longest: 3, thisWeek: 0 });
    // a gap week breaks the streak
    const wk5 = new Date(T0 + 28 * DAY_MS + DAY_MS);
    expect(weeklyStreak(s, wk5).current).toBe(0);
    expect(weeklyStreak(s, wk5).longest).toBe(3);
  });

  it('computes adherence over completed weeks', () => {
    const s = [...linear(6), session(14, [entry('squat', 80, ok)])]; // weeks: 3, 3, 1
    expect(adherence(s, new Date(T0 + 21 * DAY_MS))).toBeCloseTo(7 / 9);
    expect(adherence([], new Date())).toBeNull();
  });

  it('sums lifetime totals and compares tonnage', () => {
    const s = [session(0, [entry('squat', 100, ok)], { finishedAt: T0 + 3600_000 })];
    const l = lifetime(s);
    expect(l).toMatchObject({ tonnage: 2500, reps: 25, sessions: 1 });
    expect(l.hours).toBeCloseTo(1);
    expect(tonnageComparison(300)).toBeNull();
    expect(tonnageComparison(2500)).toBe('≈ 1.7 cars');
    expect(tonnageComparison(19_200)).toBe('≈ 1.6 double-decker buses');
    expect(tonnageComparison(1_500_000)).toBe('≈ 3.6 space stations');
    expect(trainingDays(s).get(isoDate(new Date(T0)))!.tonnage).toBe(2500);
  });
});

describe('bodyweight & strength level', () => {
  it('uses latest logged bodyweight, else the setting', () => {
    const s = [session(0, [], { bodyweight: 80 }), session(2, [], { bodyweight: 81.5 })];
    expect(currentBodyweight(s)).toBe(81.5);
    expect(currentBodyweight([], { bodyweight: 75 })).toBe(75);
    expect(currentBodyweight([])).toBeNull();
  });

  it('classifies strength levels with the next target', () => {
    const lvl = strengthLevel('squat', 120, 80, 'male')!; // 1.5 × BW
    expect(lvl.label).toBe('Intermediate');
    expect(lvl.next).toMatchObject({ label: 'Advanced', kg: 40 });
    expect(strengthLevel('squat', 70, 80, 'male')!.label).toBe('Beginner');
    expect(strengthLevel('squat', 250, 80, 'male')!.next).toBeUndefined();
    expect(strengthLevel('squat', 80, 80, 'female')!.label).toBe('Intermediate');
    expect(strengthLevel('power-clean', 80, 80, 'male')).toBeNull();
  });
});

describe('demo data', () => {
  it('produces PRs, milestones, streaks and bodyweights', () => {
    const program = { ...defaultProgram(), mesoStart: isoDate(new Date(T0 - 70 * DAY_MS)) };
    const demo = generateDemoSessions(SEED_EXERCISES, SEED_TEMPLATES, program, 10, new Date(T0));
    expect(personalRecords(demo).length).toBeGreaterThan(20);
    expect(milestones({ sessions: demo, exercises: SEED_EXERCISES }).filter((m) => m.earnedAt).length).toBeGreaterThan(3);
    expect(currentBodyweight(demo)).toBeGreaterThan(70);
    expect(weeklyStreak(demo, new Date(T0)).longest).toBeGreaterThan(0);
  });
});
