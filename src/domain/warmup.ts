import { roundTo } from './util';

export interface WarmupSet {
  weight: number;
  reps: number;
}

/**
 * Warm-up ramp: 2×5 with the empty bar, then 5 @ 40%, 3 @ 60%, 2 @ 80% of the work weight.
 * Steps that round to the bar or to the work weight (or duplicate) are dropped.
 */
export function warmupSets(work: number, bar = 20, step = 2.5): WarmupSet[] {
  if (work <= bar) return [];
  const sets: WarmupSet[] = [
    { weight: bar, reps: 5 },
    { weight: bar, reps: 5 },
  ];
  const ramp: [number, number][] = [
    [0.4, 5],
    [0.6, 3],
    [0.8, 2],
  ];
  for (const [pct, reps] of ramp) {
    const w = roundTo(work * pct, step);
    const last = sets[sets.length - 1].weight;
    if (w > last && w < work) sets.push({ weight: w, reps });
  }
  return sets;
}
