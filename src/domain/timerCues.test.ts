import { describe, expect, it } from 'vitest';
import { cuesBetween, type Cue } from './timerCues';

/** Simulate a timer observed every `step` ms from `fromMs` down to `toMs` remaining. */
function run(fromMs: number, toMs: number, step: number, countdown = true): Cue[] {
  const out: Cue[] = [];
  let prev: number | null = null;
  for (let t = fromMs; t >= toMs; t -= step) {
    out.push(...cuesBetween(prev, t, { countdown }));
    prev = t;
  }
  return out;
}

describe('rest timer cues', () => {
  it('plays 3-2-1 ticks and one end sound with 250 ms updates', () => {
    expect(run(10_000, -2_000, 250)).toEqual(['tick', 'tick', 'tick', 'end']);
  });

  it('works with irregular (jittery) updates without duplicates', () => {
    const samples = [5000, 3100, 2990, 2950, 2001, 1999, 1200, 1000, 400, 10, -3, -900, -1000];
    const out: Cue[] = [];
    samples.forEach((t, i) => out.push(...cuesBetween(i ? samples[i - 1] : null, t, { countdown: true })));
    expect(out).toEqual(['tick', 'tick', 'tick', 'end']);
  });

  it('plays only the end sound when an update jumps past the countdown', () => {
    expect(cuesBetween(10_000, -2_000, { countdown: true })).toEqual(['end']);
    expect(cuesBetween(3_500, 1_500, { countdown: true })).toEqual(['tick']); // one tick, not two
  });

  it('stays silent when the end is noticed too late (app was in the background)', () => {
    expect(cuesBetween(10_000, -10_000, { countdown: true })).toEqual([]);
  });

  it('only plays the end sound when the countdown is off', () => {
    expect(run(10_000, -1_000, 250, false)).toEqual(['end']);
  });

  it('ignores the first observation, extensions and restarts', () => {
    expect(cuesBetween(null, 2_500, { countdown: true })).toEqual([]);
    expect(cuesBetween(2_500, 32_500, { countdown: true })).toEqual([]); // +30 s
    expect(cuesBetween(-4_000, 90_000, { countdown: true })).toEqual([]); // new rest started
    expect(cuesBetween(1_000, null, { countdown: true })).toEqual([]); // skipped
  });
});
