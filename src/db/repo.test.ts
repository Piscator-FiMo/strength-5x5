import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { exportData, finishSession, importData, resetAll, startSession, tapSet, adjustRest, updateExercise, updateSettings } from './repo';
import type { Settings } from '../types';
import { planWorkout } from '../domain/recommendations';
import { computeLiftState } from '../domain/progression';
import type { Program } from '../types';

async function ctx() {
  const [exercises, templates, sessions, program] = await Promise.all([
    db.exercises.toArray(),
    db.templates.orderBy('order').toArray(),
    db.sessions.toArray(),
    db.meta.get('program'),
  ]);
  return { exercises, templates, sessions, program: program!.value as Program };
}
const active = async () => (await db.sessions.where('status').equals('active').first())!;

describe('repo (IndexedDB)', () => {
  beforeEach(async () => {
    await db.open();
    await resetAll();
  });

  it('seeds exercises, templates and program', async () => {
    const c = await ctx();
    expect(c.exercises.map((e) => e.id)).toContain('squat');
    expect(c.templates.map((t) => t.name)).toEqual(['Workout A', 'Workout B']);
    expect(c.program.rotation).toEqual(['workout-a', 'workout-b']);
  });

  it('runs a live session: tap cycle, rest timer, finish, progression', async () => {
    const c = await ctx();
    await startSession(planWorkout(c.templates[0], c));
    const squat = c.exercises.find((e) => e.id === 'squat')!;

    let s = await active();
    expect(s.entries[0].weight).toBe(40);
    expect(s.entries[0].reps).toEqual([null, null, null, null, null]);

    // first tap logs target reps and starts success rest
    await tapSet(s, 0, 0, squat, true);
    s = await active();
    expect(s.entries[0].reps[0]).toBe(5);
    expect(s.restEndsAt! - s.restStartedAt!).toBe(squat.restSecSuccess * 1000);

    // second tap = missed rep → longer rest for the same set
    await tapSet(s, 0, 0, squat, true);
    s = await active();
    expect(s.entries[0].reps[0]).toBe(4);
    expect(s.restEndsAt! - s.restStartedAt!).toBe(squat.restSecFail * 1000);

    // tap down to 0, then clear → timer cleared
    for (let i = 0; i < 4; i++) {
      await tapSet(s, 0, 0, squat, true);
      s = await active();
    }
    expect(s.entries[0].reps[0]).toBe(0);
    await tapSet(s, 0, 0, squat, true);
    s = await active();
    expect(s.entries[0].reps[0]).toBeNull();
    expect(s.restEndsAt).toBeUndefined();

    // +30 s and skip
    await tapSet(s, 0, 0, squat, true);
    s = await active();
    const end = s.restEndsAt!;
    await adjustRest(s, 30);
    s = await active();
    expect(s.restEndsAt).toBe(end + 30_000);
    await adjustRest(s, 'skip');
    s = await active();
    expect(s.restEndsAt).toBeUndefined();

    // complete every set
    for (let ei = 0; ei < s.entries.length; ei++) {
      for (let si = 0; si < s.entries[ei].reps.length; si++) {
        if (s.entries[ei].reps[si] === null) {
          await tapSet(s, ei, si, c.exercises.find((x) => x.id === s.entries[ei].exerciseId), true);
          s = await active();
        }
      }
    }
    expect(s.restEndsAt).toBeUndefined(); // no timer after the very last set
    await finishSession(s, { rpe: 7 });

    const after = await ctx();
    expect(after.sessions[0].status).toBe('done');
    expect(computeLiftState(squat, after.sessions).workingWeight).toBe(42.5);
    // rotation moves to B
    const next = planWorkout(after.templates[1], after);
    expect(next.items.find((i) => i.exerciseId === 'squat')!.weight).toBe(42.5);
  });

  it('round-trips a backup and rejects junk', async () => {
    const c = await ctx();
    await startSession(planWorkout(c.templates[0], c));
    const backup = JSON.parse(JSON.stringify(await exportData()));
    await resetAll();
    expect(await db.sessions.count()).toBe(0);
    await importData(backup);
    expect(await db.sessions.count()).toBe(1);
    await expect(importData({ foo: 1 })).rejects.toThrow();
    expect(await db.sessions.count()).toBe(1);
  });

  it('keeps every one of several quick settings and exercise edits', async () => {
    await Promise.all([
      updateSettings((cur) => ({ plates: cur.plates.filter((p) => p !== 25) })),
      updateSettings((cur) => ({ plates: cur.plates.filter((p) => p !== 1.25) })),
      updateSettings({ sex: 'female' }),
      updateSettings({ bodyweight: 70 }),
    ]);
    const st = (await db.meta.get('settings'))!.value as Settings;
    expect(st.plates).toEqual([20, 15, 10, 5, 2.5]);
    expect(st).toMatchObject({ sex: 'female', bodyweight: 70, sound: true });

    await Promise.all([updateExercise('squat', { increment: 5 }), updateExercise('squat', { barWeight: 15 })]);
    expect(await db.exercises.get('squat')).toMatchObject({ increment: 5, barWeight: 15, name: 'Squat' });

    // undefined clears an optional field
    await updateSettings({ bodyweight: undefined });
    expect('bodyweight' in ((await db.meta.get('settings'))!.value as Settings)).toBe(false);
  });
});
