export type Cue = 'tick' | 'end';

/** Countdown ticks at these remaining seconds. */
export const COUNTDOWN_SECONDS = [3, 2, 1];
/** Don't play the end sound if we only notice the end this late (e.g. returning from the background). */
export const LATE_LIMIT_MS = 5000;

/**
 * Sounds to play for a timer update from `prevMs` to `curMs` remaining (ms, negative = overdue).
 * Robust to irregular ticks: at most one tick per update, ticks are skipped when the update already
 * reaches the end, and nothing is played when the timer was extended or restarted (remaining grew).
 */
export function cuesBetween(prevMs: number | null, curMs: number | null, opts: { countdown: boolean }): Cue[] {
  if (prevMs === null || curMs === null || curMs >= prevMs) return [];
  if (prevMs > 0 && curMs <= 0) return -curMs <= LATE_LIMIT_MS ? ['end'] : [];
  if (opts.countdown && curMs > 0 && COUNTDOWN_SECONDS.some((s) => prevMs > s * 1000 && curMs <= s * 1000)) return ['tick'];
  return [];
}
