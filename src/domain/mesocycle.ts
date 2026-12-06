import type { Exercise, Program, Session } from '../types';
import { entryResult } from './progression';
import { sessionTonnage } from './metrics';
import { DAY_MS, parseIsoDate } from './util';

export interface MesoInfo {
  cycle: number;
  week: number;
  totalWeeks: number;
  isDeloadWeek: boolean;
  cycleStart: Date;
  cycleEnd: Date;
}

export function mesoInfo(program: Program, now = new Date()): MesoInfo {
  const start = parseIsoDate(program.mesoStart);
  const total = Math.max(1, program.mesoWeeks);
  const weeksSince = Math.max(0, Math.floor((now.getTime() - start.getTime()) / (7 * DAY_MS)));
  const cycleIdx = Math.floor(weeksSince / total);
  const week = (weeksSince % total) + 1;
  const cycleStart = new Date(start.getTime() + cycleIdx * total * 7 * DAY_MS);
  const cycleEnd = new Date(cycleStart.getTime() + total * 7 * DAY_MS);
  return {
    cycle: cycleIdx + 1,
    week,
    totalWeeks: total,
    isDeloadWeek: program.deloadEnabled && total > 1 && week === total,
    cycleStart,
    cycleEnd,
  };
}

export function cycleOf(program: Program, date: Date): number {
  return mesoInfo(program, date).cycle;
}

export interface CycleSummary {
  cycle: number;
  start: Date;
  sessions: number;
  tonnage: number;
  /** per exercise: first and last working weight in this cycle (non-deload sessions) */
  lifts: { exerciseId: string; name: string; from: number; to: number; successRate: number }[];
}

export function cycleSummaries(program: Program, sessions: Session[], exercises: Exercise[]): CycleSummary[] {
  const byCycle = new Map<number, Session[]>();
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    const c = cycleOf(program, new Date(s.date));
    byCycle.set(c, [...(byCycle.get(c) ?? []), s]);
  }
  const names = new Map(exercises.map((e) => [e.id, e.name]));
  return [...byCycle.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([cycle, list]) => {
      list.sort((a, b) => a.date.localeCompare(b.date));
      const lifts = new Map<string, { from: number; to: number; n: number; ok: number }>();
      for (const s of list) {
        if (s.deload) continue;
        for (const e of s.entries) {
          const r = entryResult(e);
          if (r === 'skipped') continue;
          const l = lifts.get(e.exerciseId) ?? { from: e.weight, to: e.weight, n: 0, ok: 0 };
          l.to = e.weight;
          l.n += 1;
          if (r === 'success') l.ok += 1;
          lifts.set(e.exerciseId, l);
        }
      }
      return {
        cycle,
        start: mesoInfo(program, new Date(list[0].date)).cycleStart,
        sessions: list.length,
        tonnage: list.reduce((t, s) => t + sessionTonnage(s), 0),
        lifts: [...lifts.entries()].map(([id, l]) => ({
          exerciseId: id,
          name: names.get(id) ?? id,
          from: l.from,
          to: l.to,
          successRate: l.n ? l.ok / l.n : 0,
        })),
      };
    });
}
