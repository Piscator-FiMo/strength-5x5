import type { Exercise, Session, Settings, WeighIn } from '../types';
import { entryResult, type LiftPoint, type LiftState } from './progression';
import { entryBestE1rm, sessionTonnage } from './metrics';
import { DAY_MS, isoDate, parseIsoDate, weekKey } from './util';

const WEEK_MS = 7 * DAY_MS;

function doneSorted(sessions: Session[]): Session[] {
  return sessions.filter((s) => s.status === 'done').sort((a, b) => a.date.localeCompare(b.date));
}

const ts = (iso: string) => new Date(iso).getTime();

// ───────────────────────── progress & projection ─────────────────────────

export interface SinceStart {
  first: number;
  /** last weight lifted (non-deload) */
  current: number;
  deltaKg: number;
  deltaPct: number;
  firstDate: string;
}

export function progressSinceStart(st: LiftState): SinceStart | null {
  const pts = st.history.filter((p) => !p.deload);
  if (!pts.length) return null;
  const first = pts[0].weight;
  const current = pts[pts.length - 1].weight;
  return { first, current, deltaKg: current - first, deltaPct: first ? (current - first) / first : 0, firstDate: pts[0].date };
}

/**
 * Progression rate in kg/week: least-squares slope over non-deload sessions within
 * `weeks` before the most recent one. Null with fewer than 3 points or < 1 week of span.
 */
export function progressRate(history: LiftPoint[], weeks = 8): number | null {
  const pts = history.filter((p) => !p.deload);
  if (pts.length < 3) return null;
  const lastT = ts(pts[pts.length - 1].date);
  const win = pts.filter((p) => lastT - ts(p.date) <= weeks * WEEK_MS);
  if (win.length < 3) return null;
  const xs = win.map((p) => ts(p.date) / WEEK_MS);
  if (xs[xs.length - 1] - xs[0] < 1) return null;
  const ys = win.map((p) => p.weight);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den ? num / den : null;
}

/** When `target` is reached at `rate` kg/week. Returns `from` if already reached, null if not progressing. */
export function projectDate(current: number, rate: number | null, target: number, from: Date): Date | null {
  if (target <= current) return from;
  if (!rate || rate <= 0) return null;
  return new Date(from.getTime() + ((target - current) / rate) * WEEK_MS);
}

/** Two points for a dashed projection line: to the goal (if within a year) or `maxWeeks` ahead. */
export function projectionLine(
  from: Date,
  current: number,
  rate: number | null,
  target?: number,
  maxWeeks = 6,
): [number, number][] | null {
  if (!rate || rate <= 0) return null;
  let weeks = maxWeeks;
  if (target && target > current) {
    const w = (target - current) / rate;
    if (w <= 52) weeks = w;
  }
  return [
    [from.getTime(), current],
    [from.getTime() + weeks * WEEK_MS, current + rate * weeks],
  ];
}

// ───────────────────────── strength total ─────────────────────────

export const TOTAL_LIFTS = ['squat', 'bench', 'deadlift'];

export interface TotalPoint {
  date: string;
  total: number;
  /** all lifts of the total have data */
  complete: boolean;
}

/** Sum of best-to-date estimated 1RMs (monotonic, like a powerlifting total). */
export function strengthTotal(sessions: Session[], ids = TOTAL_LIFTS): TotalPoint[] {
  const best = new Map<string, number>();
  const out: TotalPoint[] = [];
  for (const s of doneSorted(sessions)) {
    let touched = false;
    for (const e of s.entries) {
      if (!ids.includes(e.exerciseId) || entryResult(e) === 'skipped') continue;
      const v = entryBestE1rm(e);
      if (v > (best.get(e.exerciseId) ?? 0)) best.set(e.exerciseId, v);
      touched = true;
    }
    if (!touched) continue;
    const total = [...best.values()].reduce((a, b) => a + b, 0);
    out.push({ date: s.date, total: Math.round(total * 10) / 10, complete: ids.every((id) => best.has(id)) });
  }
  return out;
}

// ───────────────────────── personal records ─────────────────────────

export interface PrEvent {
  date: string;
  sessionId: string;
  exerciseId: string;
  /** weight: heaviest fully completed working weight; e1rm: best estimated 1RM */
  kind: 'weight' | 'e1rm';
  value: number;
  previous: number;
}

/**
 * Chronological PR events. The first session of a lift sets the baseline (no event).
 * An e1RM PR is only reported when the same entry did not already set a weight PR.
 */
export function personalRecords(sessions: Session[]): PrEvent[] {
  const bestW = new Map<string, number>();
  const bestE = new Map<string, number>();
  const out: PrEvent[] = [];
  for (const s of doneSorted(sessions)) {
    for (const e of s.entries) {
      const r = entryResult(e);
      if (r === 'skipped') continue;
      const id = e.exerciseId;
      let weightPr = false;
      if (r === 'success') {
        const prev = bestW.get(id);
        if (prev !== undefined && e.weight > prev) {
          out.push({ date: s.date, sessionId: s.id, exerciseId: id, kind: 'weight', value: e.weight, previous: prev });
          weightPr = true;
        }
        if (prev === undefined || e.weight > prev) bestW.set(id, e.weight);
      }
      const e1 = Math.round(entryBestE1rm(e) * 10) / 10;
      const prevE = bestE.get(id);
      if (prevE !== undefined && e1 > prevE && !weightPr) {
        out.push({ date: s.date, sessionId: s.id, exerciseId: id, kind: 'e1rm', value: e1, previous: prevE });
      }
      if (prevE === undefined || e1 > prevE) bestE.set(id, e1);
    }
  }
  return out;
}

export interface LiftBest {
  exerciseId: string;
  bestWeight: number;
  bestWeightDate?: string;
  bestE1rm: number;
  bestE1rmDate?: string;
}

export function liftBests(sessions: Session[], exerciseId: string): LiftBest {
  const b: LiftBest = { exerciseId, bestWeight: 0, bestE1rm: 0 };
  for (const s of doneSorted(sessions)) {
    for (const e of s.entries) {
      if (e.exerciseId !== exerciseId) continue;
      const r = entryResult(e);
      if (r === 'skipped') continue;
      if (r === 'success' && e.weight > b.bestWeight) {
        b.bestWeight = e.weight;
        b.bestWeightDate = s.date;
      }
      const e1 = entryBestE1rm(e);
      if (e1 > b.bestE1rm) {
        b.bestE1rm = e1;
        b.bestE1rmDate = s.date;
      }
    }
  }
  return b;
}

// ───────────────────────── bodyweight ─────────────────────────

/**
 * Bodyweight over time: weigh-ins (Food tab) merged with bodyweight logged after workouts.
 * One value per local day; a weigh-in wins over a workout entry on the same day.
 */
export function bodyweightSeries(sessions: Session[], weighIns: Pick<WeighIn, 'date' | 'kg'>[] = []): { date: string; bw: number }[] {
  const byDay = new Map<string, { date: string; bw: number }>();
  for (const s of doneSorted(sessions)) {
    if (typeof s.bodyweight === 'number' && s.bodyweight > 0) byDay.set(isoDate(new Date(s.date)), { date: s.date, bw: s.bodyweight });
  }
  for (const w of weighIns) {
    if (w.kg > 0) byDay.set(w.date, { date: new Date(parseIsoDate(w.date).getTime() + 8 * 3600_000).toISOString(), bw: w.kg });
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
}

export function currentBodyweight(
  sessions: Session[],
  settings?: Pick<Settings, 'bodyweight'>,
  weighIns: Pick<WeighIn, 'date' | 'kg'>[] = [],
): number | null {
  const series = bodyweightSeries(sessions, weighIns);
  return series.length ? series[series.length - 1].bw : (settings?.bodyweight ?? null);
}

// ───────────────────────── milestones ─────────────────────────

export interface Milestone {
  id: string;
  title: string;
  description: string;
  kind: 'plates' | 'bodyweight' | 'sessions';
  exerciseId?: string;
  earnedAt?: string;
  sessionId?: string;
  /** 0..1 progress towards it (1 when earned) */
  progress: number;
}

export const PLATE_MILESTONES = [60, 100, 140, 180, 220];
const PLATE_NAMES = ['1 plate', '2 plates', '3 plates', '4 plates', '5 plates'];
export const SESSION_MILESTONES = [1, 10, 25, 50, 100, 250, 500];
export const BW_MILESTONES: Record<string, number[]> = {
  squat: [1, 1.5, 2],
  deadlift: [1, 1.5, 2, 2.5],
  bench: [1, 1.5],
  ohp: [0.75, 1],
};

export interface MilestoneContext {
  sessions: Session[];
  exercises: Exercise[];
  settings?: Pick<Settings, 'bodyweight'>;
}

/**
 * All milestones: earned ones (with date) plus, per lift, the next locked ones.
 * Weight milestones count fully completed working sets (e.g. 5×5 at 100 kg).
 */
export function milestones(ctx: MilestoneContext): Milestone[] {
  const list = doneSorted(ctx.sessions);
  const names = new Map(ctx.exercises.map((e) => [e.id, e.name]));
  const out: Milestone[] = [];

  // sessions
  SESSION_MILESTONES.forEach((n) => {
    const s = list[n - 1];
    out.push({
      id: `sessions-${n}`,
      title: n === 1 ? 'First workout' : `${n} workouts`,
      description: n === 1 ? 'Logged your first session' : `Completed ${n} workouts`,
      kind: 'sessions',
      earnedAt: s?.date,
      sessionId: s?.id,
      progress: Math.min(1, list.length / n),
    });
  });

  // plates & bodyweight per lift
  const liftIds = [...new Set(list.flatMap((s) => s.entries.map((e) => e.exerciseId)))];
  const bwFallback = ctx.settings?.bodyweight ?? null;
  for (const id of liftIds) {
    const name = names.get(id) ?? id;
    const bar = ctx.exercises.find((e) => e.id === id)?.barWeight ?? 20;
    const plates = PLATE_MILESTONES.map((w, i) => ({ w, label: PLATE_NAMES[i], earned: undefined as Session | undefined }));
    const bwRatios = (BW_MILESTONES[id] ?? []).map((r) => ({ r, earned: undefined as Session | undefined }));
    let best = 0;
    let bestRatio = 0;
    let bw = bwFallback;
    for (const s of list) {
      if (s.bodyweight) bw = s.bodyweight;
      for (const e of s.entries) {
        if (e.exerciseId !== id || entryResult(e) !== 'success') continue;
        best = Math.max(best, e.weight);
        for (const p of plates) if (!p.earned && e.weight >= p.w) p.earned = s;
        if (bw) {
          bestRatio = Math.max(bestRatio, e.weight / bw);
          for (const b of bwRatios) if (!b.earned && e.weight >= b.r * bw) b.earned = s;
        }
      }
    }
    // only plate milestones that make sense for a standard bar
    if (bar === 20) {
      let lockedShown = 0;
      for (const p of plates) {
        if (!p.earned && lockedShown++ >= 1) break;
        out.push({
          id: `plates-${id}-${p.w}`,
          title: `${name}: ${p.label}`,
          description: `${p.w} kg for all sets (${p.label} per side)`,
          kind: 'plates',
          exerciseId: id,
          earnedAt: p.earned?.date,
          sessionId: p.earned?.id,
          progress: Math.min(1, best / p.w),
        });
      }
    }
    let lockedShown = 0;
    for (const b of bwRatios) {
      if (!b.earned && lockedShown++ >= 1) break;
      if (!bw && !b.earned) break;
      out.push({
        id: `bw-${id}-${b.r}`,
        title: `${name}: ${b.r === 1 ? '' : b.r + '× '}bodyweight`,
        description: `All sets with ${b.r === 1 ? 'your bodyweight' : `${b.r}× your bodyweight`}`,
        kind: 'bodyweight',
        exerciseId: id,
        earnedAt: b.earned?.date,
        sessionId: b.earned?.id,
        progress: Math.min(1, bestRatio / b.r),
      });
    }
  }

  // drop locked session milestones beyond the next one
  let lockedSessions = 0;
  return out.filter((m) => m.kind !== 'sessions' || m.earnedAt || lockedSessions++ < 1);
}

// ───────────────────────── consistency ─────────────────────────

export interface TrainingDay {
  date: string;
  tonnage: number;
  sessions: number;
  deload: boolean;
}

export function trainingDays(sessions: Session[]): Map<string, TrainingDay> {
  const m = new Map<string, TrainingDay>();
  for (const s of doneSorted(sessions)) {
    const k = isoDate(new Date(s.date));
    const d = m.get(k) ?? { date: k, tonnage: 0, sessions: 0, deload: false };
    d.tonnage += sessionTonnage(s);
    d.sessions += 1;
    d.deload = d.deload || s.deload;
    m.set(k, d);
  }
  return m;
}

function prevWeek(week: string): string {
  const d = parseIsoDate(week);
  d.setDate(d.getDate() - 7);
  return isoDate(d);
}

export interface Streak {
  /** consecutive weeks with ≥ min sessions; the current week counts once it reaches min */
  current: number;
  longest: number;
  thisWeek: number;
  min: number;
}

export function weeklyStreak(sessions: Session[], now = new Date(), min = 3): Streak {
  const counts = new Map<string, number>();
  for (const s of doneSorted(sessions)) {
    const k = weekKey(new Date(s.date));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const thisWeekKey = weekKey(now);
  const thisWeek = counts.get(thisWeekKey) ?? 0;
  let current = thisWeek >= min ? 1 : 0;
  for (let w = prevWeek(thisWeekKey); (counts.get(w) ?? 0) >= min; w = prevWeek(w)) current++;

  let longest = 0;
  const weeks = [...counts.keys()].sort();
  if (weeks.length) {
    let run = 0;
    for (let w = weeks[0]; w <= thisWeekKey; ) {
      run = (counts.get(w) ?? 0) >= min ? run + 1 : 0;
      longest = Math.max(longest, run);
      const d = parseIsoDate(w);
      d.setDate(d.getDate() + 7);
      w = isoDate(d);
    }
  }
  return { current, longest: Math.max(longest, current), thisWeek, min };
}

/** Share of planned sessions done over the last `weeks` completed weeks (or since the first session). */
export function adherence(sessions: Session[], now = new Date(), weeks = 8, perWeek = 3): number | null {
  const list = doneSorted(sessions);
  if (!list.length) return null;
  const thisWeek = weekKey(now);
  const firstWeek = weekKey(new Date(list[0].date));
  let w = prevWeek(thisWeek);
  const included = new Set<string>();
  for (let i = 0; i < weeks && w >= firstWeek; i++, w = prevWeek(w)) included.add(w);
  if (!included.size) return null;
  const n = list.filter((s) => included.has(weekKey(new Date(s.date)))).length;
  return Math.min(1, n / (included.size * perWeek));
}

// ───────────────────────── lifetime ─────────────────────────

export interface Lifetime {
  tonnage: number;
  reps: number;
  sessions: number;
  hours: number;
  firstDate?: string;
}

export function lifetime(sessions: Session[]): Lifetime {
  const list = doneSorted(sessions);
  let tonnage = 0;
  let reps = 0;
  let ms = 0;
  for (const s of list) {
    tonnage += sessionTonnage(s);
    reps += s.entries.reduce((n, e) => n + e.reps.reduce<number>((a, r) => a + (r ?? 0), 0), 0);
    if (s.finishedAt && s.finishedAt > s.startedAt) ms += Math.min(s.finishedAt - s.startedAt, 4 * 3600_000);
  }
  return { tonnage, reps, sessions: list.length, hours: ms / 3600_000, firstDate: list[0]?.date };
}

const COMPARISONS: [string, number][] = [
  ['grand pianos', 400],
  ['cars', 1_500],
  ['elephants', 6_000],
  ['T-rexes', 8_000],
  ['double-decker buses', 12_000],
  ['blue whales', 150_000],
  ['space stations', 420_000],
  ['Eiffel Towers', 7_300_000],
];

/** "≈ 3.2 elephants" style comparison for a tonnage in kg. */
export function tonnageComparison(kg: number): string | null {
  let pick: [string, number] | undefined;
  for (const c of COMPARISONS) if (kg >= c[1]) pick = c;
  if (!pick) return null;
  const n = kg / pick[1];
  return `≈ ${n >= 10 ? Math.round(n) : n.toFixed(1)} ${pick[0]}`;
}

// ───────────────────────── strength standards ─────────────────────────

export const LEVELS = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'] as const;

/**
 * Approximate 1RM ÷ bodyweight thresholds for Novice, Intermediate, Advanced, Elite
 * (below Novice = Beginner). Rough consensus values from common strength-standard tables.
 */
export const STANDARDS: Record<'male' | 'female', Record<string, [number, number, number, number]>> = {
  male: {
    squat: [1.0, 1.5, 2.0, 2.5],
    bench: [0.75, 1.0, 1.5, 2.0],
    deadlift: [1.25, 1.75, 2.25, 3.0],
    ohp: [0.5, 0.75, 1.0, 1.25],
    row: [0.6, 0.85, 1.15, 1.5],
  },
  female: {
    squat: [0.75, 1.0, 1.5, 2.0],
    bench: [0.5, 0.75, 1.0, 1.25],
    deadlift: [1.0, 1.25, 1.75, 2.25],
    ohp: [0.35, 0.5, 0.65, 0.85],
    row: [0.4, 0.6, 0.8, 1.05],
  },
};

export interface StrengthLevel {
  level: number;
  label: (typeof LEVELS)[number];
  ratio: number;
  thresholds: [number, number, number, number];
  next?: { label: (typeof LEVELS)[number]; kg: number; ratio: number };
}

export function strengthLevel(exerciseId: string, e1rm: number, bw: number, sex: 'male' | 'female'): StrengthLevel | null {
  const t = STANDARDS[sex][exerciseId];
  if (!t || bw <= 0) return null;
  const ratio = e1rm / bw;
  const level = t.filter((x) => ratio >= x).length;
  const nextRatio = t[level];
  return {
    level,
    label: LEVELS[level],
    ratio,
    thresholds: t,
    next: nextRatio === undefined ? undefined : { label: LEVELS[level + 1], ratio: nextRatio, kg: Math.max(0, Math.ceil((nextRatio * bw - e1rm) * 2) / 2) },
  };
}

// ───────────────────────── session achievements ─────────────────────────

export interface SessionAchievements {
  prs: PrEvent[];
  milestones: Milestone[];
  /** set when this session completed the weekly target, with the resulting streak */
  streak?: number;
}

export function achievementsForSession(sessionId: string, ctx: MilestoneContext, min = 3): SessionAchievements {
  const list = doneSorted(ctx.sessions);
  const s = list.find((x) => x.id === sessionId);
  if (!s) return { prs: [], milestones: [] };
  const prs = personalRecords(list).filter((p) => p.sessionId === sessionId);
  const ms = milestones(ctx).filter((m) => m.sessionId === sessionId);
  const wk = weekKey(new Date(s.date));
  const sameWeek = list.filter((x) => weekKey(new Date(x.date)) === wk);
  let streak: number | undefined;
  if (sameWeek.length >= min && sameWeek[min - 1].id === sessionId) {
    streak = weeklyStreak(list.filter((x) => x.date <= s.date), new Date(s.date), min).current;
  }
  return { prs, milestones: ms, streak };
}
