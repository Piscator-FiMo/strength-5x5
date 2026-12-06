import { computed } from 'vue';
import { doneSessions, exercises } from '../../db/store';
import { liftColor } from '../../components/charts/echarts';

/** Exercises that have at least one logged set, in library order (stable colours). */
export const usedLifts = computed(() => {
  const ids = new Set(doneSessions.value.flatMap((s) => s.entries.filter((e) => e.reps.some((r) => r !== null)).map((e) => e.exerciseId)));
  return exercises.value.filter((e) => ids.has(e.id));
});

const allIds = computed(() => exercises.value.map((e) => e.id));
export const colorOf = (id: string) => liftColor(id, allIds.value);

export const fmtDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export const signed = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${+Math.abs(v).toFixed(digits)}`;
