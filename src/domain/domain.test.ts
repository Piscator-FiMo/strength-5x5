import { describe, expect, it } from 'vitest';
import type { Session, SessionEntry } from '../types';
import { SEED_EXERCISES, SEED_TEMPLATES, defaultProgram } from '../db/seed';
import { computeLiftState, deloadWeight, entryResult } from './progression';
import { platesPerSide } from './plates';
import { warmupSets } from './warmup';
import { e1rm, liftSummary, sessionTonnage, weeklyTonnage } from './metrics';
import { readiness } from './fatigue';
import { mesoInfo } from './mesocycle';
import { nextTemplate, planWorkout } from './recommendations';
import { generateDemoSessions } from './demo';
import { DAY_MS, isoDate } from './util';

const squat = SEED_EXERCISES.find((e) => e.id === 'squat')!;
const T0 = new Date(2026, 0, 5, 18).getTime(); // a Monday

function entry(exerciseId: string, weight: number, reps: (number | null)[], target = 5): SessionEntry {
  return { exerciseId, weight, targetSets: reps.length, targetReps: target, reps, completedAt: reps.map(() => null) };
}

let n = 0;
function session(dayOffset: number, entries: SessionEntry[], extra: Partial<Session> = {}): Session {
  const t = T0 + dayOffset * DAY_MS;
  return {
    id: `s${n++}`,
    date: new Date(t).toISOString(),
    templateId: 'workout-a',
    templateName: 'Workout A',
    status: 'done',
    deload: false,
    entries,
    startedAt: t,
    ...extra,
  };
}

const ok = [5, 5, 5, 5, 5];
const miss = [5, 5, 5, 4, 3];

describe('progression', () => {
  it('classifies entries', () => {
    expect(entryResult(entry('squat', 60, ok))).toBe('success');
    expect(entryResult(entry('squat', 60, miss))).toBe('fail');
    expect(entryResult(entry('squat', 60, [5, 5, null, null, null]))).toBe('fail');
    expect(entryResult(entry('squat', 60, [null, null, null, null, null]))).toBe('skipped');
  });

  it('starts at start weight and adds increment on success', () => {
    expect(computeLiftState(squat, []).workingWeight).toBe(40);
    const st = computeLiftState(squat, [session(0, [entry('squat', 40, ok)]), session(2, [entry('squat', 42.5, ok)])]);
    expect(st.workingWeight).toBe(45);
    expect(st.failStreak).toBe(0);
  });

  it('repeats on failure and deloads 10% after three failures', () => {
    const s = [
      session(0, [entry('squat', 100, miss)]),
      session(2, [entry('squat', 100, miss)]),
    ];
    let st = computeLiftState(squat, s);
    expect(st.workingWeight).toBe(100);
    expect(st.failStreak).toBe(2);
    st = computeLiftState(squat, [...s, session(4, [entry('squat', 100, miss)])]);
    expect(st.workingWeight).toBe(90);
    expect(st.failStreak).toBe(0);
    expect(st.resets).toBe(1);
  });

  it('a success resets the fail streak', () => {
    const st = computeLiftState(squat, [
      session(0, [entry('squat', 100, miss)]),
      session(2, [entry('squat', 100, miss)]),
      session(4, [entry('squat', 100, ok)]),
      session(6, [entry('squat', 102.5, miss)]),
    ]);
    expect(st.failStreak).toBe(1);
    expect(st.workingWeight).toBe(102.5);
  });

  it('progresses from manually overridden weight', () => {
    const st = computeLiftState(squat, [session(0, [entry('squat', 70, ok)])]);
    expect(st.workingWeight).toBe(72.5);
  });

  it('ignores planned deload sessions and active sessions', () => {
    const st = computeLiftState(squat, [
      session(0, [entry('squat', 100, ok)]),
      session(2, [entry('squat', 90, ok)], { deload: true }),
      session(4, [entry('squat', 50, ok)], { status: 'active' }),
    ]);
    expect(st.workingWeight).toBe(102.5);
  });

  it('deload weight rounds to 2.5 and is always lower but not below bar', () => {
    expect(deloadWeight(100, 0.1, 20)).toBe(90);
    expect(deloadWeight(52.5, 0.1, 20)).toBe(47.5);
    expect(deloadWeight(22.5, 0.1, 20)).toBe(20);
    expect(deloadWeight(25, 0.05, 20)).toBe(22.5);
  });
});

describe('plates & warm-up', () => {
  it('computes plates per side', () => {
    expect(platesPerSide(100).perSide).toEqual([25, 15]);
    expect(platesPerSide(62.5).perSide).toEqual([20, 1.25]);
    expect(platesPerSide(20).perSide).toEqual([]);
    expect(platesPerSide(61, 20, [20, 1.25]).remainder).toBeCloseTo(1);
  });

  it('builds warm-up ramp', () => {
    expect(warmupSets(20)).toEqual([]);
    expect(warmupSets(100)).toEqual([
      { weight: 20, reps: 5 },
      { weight: 20, reps: 5 },
      { weight: 40, reps: 5 },
      { weight: 60, reps: 3 },
      { weight: 80, reps: 2 },
    ]);
    const light = warmupSets(30);
    expect(light.every((s) => s.weight < 30)).toBe(true);
  });
});

describe('metrics', () => {
  it('computes e1rm and tonnage', () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 1);
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 0)).toBe(0);
    const s = session(0, [entry('squat', 100, ok), entry('bench', 50, [5, 5, 5, 5, null])]);
    expect(sessionTonnage(s)).toBe(2500 + 1000);
  });

  it('summarises lifts and weeks', () => {
    const s = [session(0, [entry('squat', 100, ok)]), session(2, [entry('squat', 102.5, miss)]), session(7, [entry('squat', 102.5, ok)])];
    const sum = liftSummary('squat', s);
    expect(sum.sessions).toBe(3);
    expect(sum.successRate).toBeCloseTo(2 / 3);
    expect(sum.bestSuccessWeight).toBe(102.5);
    expect(weeklyTonnage(s)).toHaveLength(2);
  });
});

describe('fatigue', () => {
  it('is good with no history', () => {
    const r = readiness([], new Date(T0));
    expect(r.level).toBe('good');
    expect(r.acwr).toBeNull();
  });

  it('drops with failures, high RPE and no rest', () => {
    const s = [
      session(0, [entry('squat', 100, miss), entry('bench', 70, miss)], { rpe: 10 }),
      session(2, [entry('squat', 100, miss), entry('bench', 70, miss)], { rpe: 10 }),
      session(4, [entry('squat', 100, miss), entry('bench', 70, ok)], { rpe: 9.5 }),
    ];
    const r = readiness(s, new Date(T0 + 4 * DAY_MS + 3600_000));
    expect(r.level).toBe('fatigued');
    expect(r.factors.length).toBeGreaterThan(1);
  });
});

describe('mesocycle', () => {
  it('computes week and deload week', () => {
    const p = { ...defaultProgram(), mesoStart: isoDate(new Date(T0)), mesoWeeks: 6 };
    expect(mesoInfo(p, new Date(T0)).week).toBe(1);
    const w6 = mesoInfo(p, new Date(T0 + 5 * 7 * DAY_MS + DAY_MS));
    expect(w6.week).toBe(6);
    expect(w6.isDeloadWeek).toBe(true);
    const next = mesoInfo(p, new Date(T0 + 6 * 7 * DAY_MS));
    expect(next.cycle).toBe(2);
    expect(next.week).toBe(1);
    expect(mesoInfo({ ...p, deloadEnabled: false }, new Date(T0 + 5 * 7 * DAY_MS)).isDeloadWeek).toBe(false);
  });
});

describe('recommendations', () => {
  const program = { ...defaultProgram(), mesoStart: isoDate(new Date(T0)) };
  const ctx = (sessions: Session[], now: number) => ({ exercises: SEED_EXERCISES, templates: SEED_TEMPLATES, program, sessions, now: new Date(now) });

  it('alternates templates', () => {
    expect(nextTemplate(program, SEED_TEMPLATES, [])!.id).toBe('workout-a');
    expect(nextTemplate(program, SEED_TEMPLATES, [session(0, [])])!.id).toBe('workout-b');
  });

  it('plans progressed weights', () => {
    const s = [session(0, [entry('squat', 60, ok), entry('bench', 40, miss)])];
    const plan = planWorkout(SEED_TEMPLATES[0], ctx(s, T0 + 2 * DAY_MS));
    const byId = Object.fromEntries(plan.items.map((i) => [i.exerciseId, i]));
    expect(byId.squat.weight).toBe(62.5);
    expect(byId.bench.weight).toBe(40);
    expect(byId.row.weight).toBe(30);
    expect(plan.deload).toBe(false);
  });

  it('applies deload week: lighter and fewer sets', () => {
    const s = [session(0, [entry('squat', 100, ok)])];
    const plan = planWorkout(SEED_TEMPLATES[0], ctx(s, T0 + 5 * 7 * DAY_MS + DAY_MS));
    expect(plan.deload).toBe(true);
    const sq = plan.items.find((i) => i.exerciseId === 'squat')!;
    expect(sq.weight).toBe(92.5);
    expect(sq.sets).toBe(3);
  });

  it('reduces weight after a long break and warns before a deload', () => {
    const s = [session(0, [entry('squat', 100, miss)]), session(2, [entry('squat', 100, miss)])];
    const soon = planWorkout(SEED_TEMPLATES[0], ctx(s, T0 + 4 * DAY_MS));
    expect(soon.advice.some((a) => a.title.includes('last chance'))).toBe(true);
    const late = planWorkout(SEED_TEMPLATES[0], ctx(s, T0 + 20 * DAY_MS));
    expect(late.items.find((i) => i.exerciseId === 'squat')!.weight).toBe(90);
  });

  it('demo data runs end to end and progresses', () => {
    const demo = generateDemoSessions(SEED_EXERCISES, SEED_TEMPLATES, { ...program, mesoStart: isoDate(new Date(T0 - 70 * DAY_MS)) }, 10, new Date(T0));
    expect(demo.length).toBeGreaterThan(20);
    const st = computeLiftState(squat, demo);
    expect(st.workingWeight).toBeGreaterThan(squat.startWeight + 20);
  });
});
