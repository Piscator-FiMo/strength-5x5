import type { Exercise, Program, Session, WorkoutTemplate } from '../types';
import { computeAllLiftStates, deloadWeight, FAILS_BEFORE_DELOAD, type LiftState } from './progression';
import { readiness, type Readiness } from './fatigue';
import { mesoInfo, type MesoInfo } from './mesocycle';
import { DAY_MS, daysBetween, roundTo } from './util';

export interface PlannedExercise {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  weight: number;
  reason: string;
}

export interface Advice {
  level: 'info' | 'warn' | 'alert';
  title: string;
  text: string;
}

export interface NextWorkout {
  template: WorkoutTemplate;
  deload: boolean;
  meso: MesoInfo;
  readiness: Readiness;
  items: PlannedExercise[];
  advice: Advice[];
}

export interface PlanContext {
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  program: Program;
  sessions: Session[];
  now?: Date;
}

export const LONG_BREAK_DAYS = 14;
export const STALL_RESETS = 2;
export const STALL_WINDOW_DAYS = 84;

export function nextTemplate(program: Program, templates: WorkoutTemplate[], sessions: Session[]): WorkoutTemplate | undefined {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const rotation = program.rotation.filter((id) => byId.has(id));
  if (!rotation.length) return [...templates].sort((a, b) => a.order - b.order)[0];
  const last = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((s) => rotation.includes(s.templateId));
  if (!last) return byId.get(rotation[0]);
  const idx = rotation.indexOf(last.templateId);
  return byId.get(rotation[(idx + 1) % rotation.length]);
}

/**
 * Plan a workout for a template.
 * @param forceDeload override: true/false forces, undefined follows the mesocycle
 */
export function planWorkout(template: WorkoutTemplate, ctx: PlanContext, forceDeload?: boolean): NextWorkout {
  const now = ctx.now ?? new Date();
  const states = computeAllLiftStates(ctx.exercises, ctx.sessions);
  const meso = mesoInfo(ctx.program, now);
  const ready = readiness(ctx.sessions, now);
  const deload = forceDeload ?? meso.isDeloadWeek;
  const exById = new Map(ctx.exercises.map((e) => [e.id, e]));

  const items: PlannedExercise[] = [];
  for (const te of template.exercises) {
    const ex = exById.get(te.exerciseId);
    if (!ex) continue;
    const st = states[ex.id];
    let weight = st.workingWeight;
    let sets = te.sets;
    let reason = st.reason;
    const daysOff = st.lastDate ? daysBetween(new Date(st.lastDate), now) : null;
    if (deload) {
      weight = Math.max(ex.barWeight, roundTo(st.workingWeight * (1 - ctx.program.mesoDeloadPct)));
      sets = Math.min(sets, Math.max(1, sets - 2));
      reason = `Deload: −${Math.round(ctx.program.mesoDeloadPct * 100)}% and fewer sets (working weight ${st.workingWeight} kg stays)`;
    } else if (daysOff !== null && daysOff >= LONG_BREAK_DAYS) {
      weight = deloadWeight(st.workingWeight, 0.1, ex.barWeight);
      reason = `${daysOff} days since last ${ex.name} → −10% to ease back in`;
    }
    items.push({ exerciseId: ex.id, name: ex.name, sets, reps: te.reps, weight, reason });
  }

  return {
    template,
    deload,
    meso,
    readiness: ready,
    items,
    advice: buildAdvice(ctx, template, states, meso, ready, deload, now),
  };
}

function buildAdvice(
  ctx: PlanContext,
  template: WorkoutTemplate,
  states: Record<string, LiftState>,
  meso: MesoInfo,
  ready: Readiness,
  deload: boolean,
  now: Date,
): Advice[] {
  const out: Advice[] = [];
  const exById = new Map(ctx.exercises.map((e) => [e.id, e]));

  if (ready.level === 'fatigued' && !deload) {
    out.push({
      level: 'alert',
      title: 'Signs of accumulated fatigue',
      text: `${ready.factors.join('. ')}. Consider an extra rest day or switching this session to a deload.`,
    });
  } else if (ready.level === 'caution') {
    out.push({ level: 'warn', title: 'Recovery is moderate', text: ready.factors.join('. ') + '.' });
  }

  if (deload) {
    out.push({
      level: 'info',
      title: `Deload week (${meso.week}/${meso.totalWeeks})`,
      text: 'Lighter weights and fewer sets let fatigue dissipate. Progression resumes from your working weights next week.',
    });
  } else if (ctx.program.deloadEnabled && meso.totalWeeks > 1 && meso.week === meso.totalWeeks - 1) {
    out.push({ level: 'info', title: 'Deload next week', text: `Week ${meso.week}/${meso.totalWeeks} of mesocycle ${meso.cycle}. Push hard this week.` });
  }

  for (const te of template.exercises) {
    const ex = exById.get(te.exerciseId);
    const st = states[te.exerciseId];
    if (!ex || !st) continue;
    if (st.failStreak === FAILS_BEFORE_DELOAD - 1) {
      out.push({
        level: 'warn',
        title: `${ex.name}: last chance at ${st.workingWeight} kg`,
        text: `Failed ${st.failStreak}× in a row. Another miss triggers a ${Math.round(ex.deloadPct * 100)}% deload. Rest the full 5 min between sets.`,
      });
    }
    const recentResets = st.resetDates.filter((d) => now.getTime() - new Date(d).getTime() < STALL_WINDOW_DAYS * DAY_MS).length;
    if (recentResets >= STALL_RESETS) {
      const next = te.sets >= 5 ? '3×5' : te.sets >= 3 && te.reps >= 5 ? '3×3' : 'a different program (e.g. Texas Method / Madcow)';
      out.push({
        level: 'warn',
        title: `${ex.name} has stalled`,
        text: `${recentResets} failure deloads in the last ${STALL_WINDOW_DAYS / 7} weeks. Consider switching ${ex.name} to ${next}${te.sets >= 3 ? ' in the workout template' : ''}.`,
      });
    }
  }

  if (ready.daysSinceLast !== null && ready.daysSinceLast >= 7) {
    out.push({
      level: 'info',
      title: `${ready.daysSinceLast} days since last workout`,
      text: ready.daysSinceLast >= LONG_BREAK_DAYS ? 'Weights were reduced 10% to ease back in.' : 'Expect it to feel heavier than usual. Warm up thoroughly.',
    });
  }

  return out;
}
