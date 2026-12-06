<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Chart from '../../components/charts/Chart.vue';
import { C, axisCommon, baseOption, timeAxis } from '../../components/charts/echarts';
import { doneSessions, program, sessions } from '../../db/store';
import { updateExercise } from '../../db/repo';
import { computeLiftState } from '../../domain/progression';
import { entryBestE1rm, liftSummary } from '../../domain/metrics';
import { personalRecords, progressRate, progressSinceStart, projectDate, projectionLine } from '../../domain/stats';
import { DAY_MS, parseIsoDate } from '../../domain/util';
import StatTile from '../../components/StatTile.vue';
import { fmtDate, signed, usedLifts } from './shared';

const pickedId = ref<string | null>(null);
const lift = computed(() => usedLifts.value.find((e) => e.id === pickedId.value) ?? usedLifts.value[0]);

const state = computed(() => (lift.value ? computeLiftState(lift.value, sessions.value) : null));
const summary = computed(() => (lift.value ? liftSummary(lift.value.id, sessions.value) : null));
const since = computed(() => (state.value ? progressSinceStart(state.value) : null));
const rate = computed(() => (state.value ? progressRate(state.value.history) : null));
const goal = computed(() => lift.value?.goalWeight);

// ── goal editing
const goalText = ref('');
watch(
  lift,
  (l) => {
    goalText.value = l?.goalWeight ? String(l.goalWeight) : '';
  },
  { immediate: true },
);
async function saveGoal() {
  if (!lift.value) return;
  const v = parseFloat(goalText.value.replace(',', '.'));
  await updateExercise(lift.value.id, { goalWeight: Number.isFinite(v) && v > 0 ? v : undefined });
}
async function clearGoal() {
  goalText.value = '';
  await saveGoal();
}

const lastDate = computed(() => {
  const h = state.value?.history ?? [];
  return h.length ? new Date(h[h.length - 1].date) : new Date();
});
const goalInfo = computed(() => {
  if (!goal.value || !state.value) return null;
  const current = state.value.workingWeight;
  const start = since.value?.first ?? lift.value!.startWeight;
  const pct = goal.value > start ? Math.max(0, Math.min(1, (current - start) / (goal.value - start))) : 1;
  const eta = projectDate(current, rate.value, goal.value, lastDate.value);
  const reached = current >= goal.value;
  let text: string;
  if (reached) text = 'Goal reached! Time to set a new one.';
  else if (!eta) text = 'No upward trend in the last 8 weeks, so no ETA yet.';
  else {
    const weeks = Math.max(0, Math.round((eta.getTime() - Date.now()) / (7 * DAY_MS)));
    text = `At ${signed(rate.value!)} kg/week: ~${weeks} week${weeks === 1 ? '' : 's'} (${fmtDate(eta)})`;
  }
  return { pct, text, reached, toGo: Math.max(0, goal.value - current) };
});

/** Shaded planned-deload weeks across the data range. */
const deloadAreas = computed(() => {
  const p = program.value;
  if (!p.deloadEnabled || p.mesoWeeks < 2 || !doneSessions.value.length) return [];
  const first = new Date(doneSessions.value[0].date).getTime();
  const last = Date.now();
  const start = parseIsoDate(p.mesoStart).getTime();
  const len = p.mesoWeeks * 7 * DAY_MS;
  const areas: [{ xAxis: number }, { xAxis: number }][] = [];
  for (let c = Math.floor((first - start) / len) - 1; start + c * len < last; c++) {
    const a = start + c * len + (p.mesoWeeks - 1) * 7 * DAY_MS;
    const b = a + 7 * DAY_MS;
    if (b > first && a < last) areas.push([{ xAxis: a }, { xAxis: b }]);
  }
  return areas;
});

const option = computed(() => {
  const st = state.value;
  if (!st || !lift.value) return null;
  const id = lift.value.id;
  const e1 = doneSessions.value
    .flatMap((s) =>
      s.entries.filter((e) => e.exerciseId === id && e.reps.some((r) => r)).map((e) => [new Date(s.date).getTime(), Math.round(entryBestE1rm(e) * 10) / 10]),
    )
    .filter((p) => p[1] > 0);
  const prs = personalRecords(sessions.value).filter((p) => p.exerciseId === id && p.kind === 'weight');
  const proj = projectionLine(lastDate.value, st.workingWeight, rate.value, goal.value);
  return {
    ...baseOption,
    tooltip: { ...baseOption.tooltip, valueFormatter: (v: number) => `${v} kg` },
    xAxis: timeAxis(),
    yAxis: { type: 'value', scale: true, ...axisCommon, axisLabel: { ...axisCommon.axisLabel, formatter: '{value} kg' } },
    series: [
      {
        name: 'Work weight',
        type: 'line',
        data: st.history.map((p) => ({
          value: [new Date(p.date).getTime(), p.weight],
          itemStyle: { color: p.deload ? C.deload : p.result === 'success' ? C.ok : C.bad },
        })),
        symbolSize: 7,
        lineStyle: { color: C.ink, width: 2 },
        itemStyle: { color: C.ink },
        markArea: { silent: true, itemStyle: { color: 'rgba(56,189,248,0.10)' }, data: deloadAreas.value },
        markLine: goal.value
          ? {
              silent: true,
              symbol: 'none',
              lineStyle: { color: C.accent, type: 'solid', width: 1.5 },
              label: { formatter: `Goal ${goal.value} kg`, color: C.accent, position: 'insideEndTop' },
              data: [{ yAxis: goal.value }],
            }
          : undefined,
      },
      {
        name: 'Est. 1RM',
        type: 'line',
        data: e1,
        symbol: 'none',
        lineStyle: { color: C.accent, width: 1.5, type: 'dashed', opacity: 0.8 },
        itemStyle: { color: C.accent },
      },
      {
        name: 'PR',
        type: 'scatter',
        symbol: 'diamond',
        symbolSize: 11,
        z: 5,
        data: prs.map((p) => [new Date(p.date).getTime(), p.value]),
        itemStyle: { color: C.accent, borderColor: C.surface, borderWidth: 1 },
      },
      ...(proj
        ? [
            {
              name: 'Projection',
              type: 'line',
              data: proj,
              symbol: 'none',
              lineStyle: { color: C.muted, width: 1.5, type: 'dotted' },
              itemStyle: { color: C.muted },
            },
          ]
        : []),
    ],
  };
});

const pct = (v: number) => `${Math.round(v * 100)}%`;
</script>

<template>
  <div class="space-y-4">
    <div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      <button v-for="e in usedLifts" :key="e.id" type="button" class="chip shrink-0" :aria-pressed="e.id === lift?.id" @click="pickedId = e.id">
        {{ e.name }}
      </button>
    </div>

    <div v-if="state && summary" class="grid grid-cols-3 gap-2">
      <StatTile label="Next" :value="state.workingWeight" unit="kg" />
      <StatTile label="Best 5×5" :value="summary.bestSuccessWeight || '–'" unit="kg" />
      <StatTile label="Est. 1RM" :value="Math.round(summary.bestE1rm)" unit="kg" />
      <StatTile label="Since start" :value="since ? signed(since.deltaKg) : '–'" unit="kg" :sub="since ? `${signed(since.deltaPct * 100, 0)}%` : undefined" :tone="since && since.deltaKg > 0 ? 'ok' : undefined" />
      <StatTile label="Rate" :value="rate !== null ? signed(rate) : '–'" unit="kg/wk" sub="last 8 weeks" />
      <StatTile label="Success" :value="pct(summary.successRate)" :sub="`${state.resets} reset${state.resets === 1 ? '' : 's'}`" :tone="state.resets >= 2 ? 'warn' : undefined" />
    </div>

    <section class="card p-4">
      <h2 class="font-bold">{{ lift?.name }} progression</h2>
      <p class="text-xs text-muted">
        Dots: <span class="text-ok">all reps</span> · <span class="text-bad">missed</span> · <span class="text-sky-400">deload</span>.
        <span class="text-accent">◆</span> PR. Dotted line: projection at your current rate. Blue bands are deload weeks.
      </p>
      <Chart v-if="option" :option="option" height="18rem" class="mt-2" />
    </section>

    <section class="card space-y-3 p-4">
      <h2 class="font-bold">Goal</h2>
      <div class="flex items-center gap-2">
        <label class="relative flex-1">
          <input v-model="goalText" class="field tabular pr-10" inputmode="decimal" placeholder="Target working weight" @keydown.enter="saveGoal" />
          <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">kg</span>
        </label>
        <button type="button" class="btn btn-primary btn-sm" @click="saveGoal">Set</button>
        <button v-if="goal" type="button" class="btn btn-sm" @click="clearGoal">Clear</button>
      </div>
      <template v-if="goalInfo && goal">
        <div>
          <div class="tabular mb-1 flex justify-between text-xs text-muted">
            <span>{{ since?.first ?? lift?.startWeight }} kg</span>
            <span>{{ goalInfo.reached ? 'done' : `${goalInfo.toGo} kg to go` }}</span>
            <span>{{ goal }} kg</span>
          </div>
          <div class="h-3 overflow-hidden rounded-full bg-surface-2">
            <div class="h-full rounded-full" :class="goalInfo.reached ? 'bg-ok' : 'bg-accent'" :style="{ width: `${goalInfo.pct * 100}%` }" />
          </div>
        </div>
        <p class="text-sm" :class="goalInfo.reached ? 'text-ok' : 'text-muted'">{{ goalInfo.text }}</p>
      </template>
      <p v-else class="text-xs text-muted">Set a target (e.g. 100 kg for 5×5) to see a goal line, progress bar and estimated date.</p>
    </section>
  </div>
</template>
