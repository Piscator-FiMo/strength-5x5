<script setup lang="ts">
import { computed, ref } from 'vue';
import Chart from '../../components/charts/Chart.vue';
import { C, axisCommon, baseOption, timeAxis } from '../../components/charts/echarts';
import { doneSessions, exerciseName, sessions } from '../../db/store';
import { computeLiftState } from '../../domain/progression';
import { weeklyTonnage } from '../../domain/metrics';
import {
  TOTAL_LIFTS,
  adherence,
  lifetime,
  personalRecords,
  progressRate,
  progressSinceStart,
  strengthTotal,
  tonnageComparison,
  trainingDays,
  weeklyStreak,
} from '../../domain/stats';
import { parseIsoDate } from '../../domain/util';
import StatTile from '../../components/StatTile.vue';
import CalendarHeatmap from '../../components/CalendarHeatmap.vue';
import { colorOf, fmtDate, signed, usedLifts } from './shared';

defineEmits<{ navigate: [tab: string] }>();

const streak = computed(() => weeklyStreak(sessions.value));
const adh = computed(() => adherence(sessions.value));
const life = computed(() => lifetime(sessions.value));
const thisMonth = computed(() => {
  const now = new Date();
  return doneSessions.value.filter((s) => {
    const d = new Date(s.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
});

// ── strength total
const total = computed(() => strengthTotal(sessions.value));
const totalComplete = computed(() => total.value.filter((p) => p.complete));
const totalGain = computed(() => {
  const t = totalComplete.value;
  return t.length >= 2 ? t[t.length - 1].total - t[0].total : null;
});
const missingTotal = computed(() => TOTAL_LIFTS.filter((id) => !usedLifts.value.some((e) => e.id === id)).map(exerciseName));
const totalOption = computed(() => ({
  ...baseOption,
  legend: { show: false },
  xAxis: timeAxis(),
  yAxis: { type: 'value', scale: true, ...axisCommon, axisLabel: { ...axisCommon.axisLabel, formatter: '{value} kg' } },
  series: [
    {
      name: 'Total',
      type: 'line',
      step: 'end',
      symbol: 'none',
      data: totalComplete.value.map((p) => [new Date(p.date).getTime(), p.total]),
      lineStyle: { color: C.accent, width: 2.5 },
      itemStyle: { color: C.accent },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(245,165,36,0.35)' },
            { offset: 1, color: 'rgba(245,165,36,0)' },
          ],
        },
      },
    },
  ],
}));

// ── all lifts
const mode = ref<'kg' | 'pct'>('kg');
const lifts = computed(() =>
  usedLifts.value.map((ex) => {
    const st = computeLiftState(ex, sessions.value);
    return { ex, st, since: progressSinceStart(st), rate: progressRate(st.history) };
  }),
);
const allOption = computed(() => ({
  ...baseOption,
  legend: { show: false }, // the list below the chart acts as the legend
  grid: { ...baseOption.grid, top: 12 },
  tooltip: {
    ...baseOption.tooltip,
    valueFormatter: (v: number) => (mode.value === 'kg' ? `${v} kg` : `${v > 0 ? '+' : ''}${v}%`),
  },
  xAxis: timeAxis(),
  yAxis: {
    type: 'value',
    scale: mode.value === 'kg',
    ...axisCommon,
    axisLabel: { ...axisCommon.axisLabel, formatter: mode.value === 'kg' ? '{value} kg' : '{value}%' },
  },
  series: lifts.value.map(({ ex, st }) => {
    const pts = st.history.filter((p) => !p.deload);
    const first = pts[0]?.weight || 1;
    return {
      name: ex.name,
      type: 'line',
      symbol: 'circle',
      symbolSize: 4,
      data: pts.map((p) => [new Date(p.date).getTime(), mode.value === 'kg' ? p.weight : Math.round(((p.weight - first) / first) * 1000) / 10]),
      lineStyle: { color: colorOf(ex.id), width: 2 },
      itemStyle: { color: colorOf(ex.id) },
    };
  }),
}));

// ── PRs & volume
const recentPrs = computed(() => personalRecords(sessions.value).slice(-3).reverse());
const days = computed(() => trainingDays(sessions.value));
const weeks = computed(() => weeklyTonnage(sessions.value).slice(-16));
const volumeOption = computed(() => ({
  ...baseOption,
  legend: { show: false },
  xAxis: {
    type: 'category',
    data: weeks.value.map((w) => parseIsoDate(w.week).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })),
    ...axisCommon,
    splitLine: { show: false },
  },
  yAxis: { type: 'value', ...axisCommon, axisLabel: { ...axisCommon.axisLabel, formatter: '{value} t' } },
  tooltip: { ...baseOption.tooltip, valueFormatter: (v: number) => `${v} t` },
  series: [
    {
      name: 'Volume',
      type: 'bar',
      barMaxWidth: 22,
      data: weeks.value.map((w) => ({
        value: Math.round(w.tonnage / 100) / 10,
        itemStyle: { color: w.deload ? C.deload : C.accent, borderRadius: [4, 4, 0, 0] },
      })),
    },
  ],
}));
</script>

<template>
  <div class="space-y-4">
    <div class="grid grid-cols-3 gap-2">
      <StatTile
        label="Streak"
        :value="streak.current"
        :unit="streak.current === 1 ? 'week' : 'weeks'"
        :sub="`best ${streak.longest} · now ${streak.thisWeek}/${streak.min}`"
        :tone="streak.current >= 4 ? 'accent' : undefined"
      />
      <StatTile label="This month" :value="thisMonth" unit="workouts" :sub="adh !== null ? `${Math.round(adh * 100)}% on plan` : undefined" />
      <StatTile label="Lifted" :value="(life.tonnage / 1000).toFixed(1)" unit="t" :sub="tonnageComparison(life.tonnage) ?? undefined" />
      <StatTile label="Workouts" :value="life.sessions" :sub="life.firstDate ? `since ${fmtDate(life.firstDate)}` : undefined" />
      <StatTile label="Reps" :value="life.reps.toLocaleString()" />
      <StatTile label="Time" :value="life.hours.toFixed(1)" unit="h" />
    </div>

    <section class="card p-4">
      <div class="flex items-baseline justify-between gap-2">
        <h2 class="font-bold">Strength total</h2>
        <div v-if="totalComplete.length" class="tabular text-right">
          <span class="text-xl font-bold">{{ Math.round(totalComplete[totalComplete.length - 1].total) }}</span>
          <span class="text-xs text-muted"> kg</span>
          <span v-if="totalGain" class="ml-1 text-sm font-semibold text-ok">{{ signed(totalGain, 0) }}</span>
        </div>
      </div>
      <p class="text-xs text-muted">Best estimated 1RM of squat + bench + deadlift, like a powerlifting total.</p>
      <Chart v-if="totalComplete.length >= 2" :option="totalOption" height="11rem" class="mt-2" />
      <p v-else-if="missingTotal.length" class="mt-2 text-sm text-muted">Log {{ missingTotal.join(', ') }} to see your total.</p>
      <p v-else class="mt-2 text-sm text-muted">Needs a few more sessions.</p>
    </section>

    <section class="card p-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-bold">All lifts</h2>
        <div class="flex gap-1">
          <button type="button" class="chip" :aria-pressed="mode === 'kg'" @click="mode = 'kg'">kg</button>
          <button type="button" class="chip" :aria-pressed="mode === 'pct'" @click="mode = 'pct'">% gain</button>
        </div>
      </div>
      <Chart :option="allOption" height="15rem" class="mt-2" />
      <ul class="mt-3 divide-y divide-line text-sm">
        <li v-for="l in lifts" :key="l.ex.id" class="tabular flex items-center gap-2 py-2">
          <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: colorOf(l.ex.id) }" />
          <span class="min-w-0 flex-1 truncate font-semibold">{{ l.ex.name }}</span>
          <template v-if="l.since">
            <span class="text-muted">{{ l.since.first }} → {{ l.since.current }}</span>
            <span class="w-20 text-right font-semibold" :class="l.since.deltaKg > 0 ? 'text-ok' : l.since.deltaKg < 0 ? 'text-bad' : 'text-muted'">
              {{ signed(l.since.deltaKg) }} kg
            </span>
            <span class="w-16 text-right text-xs text-muted">{{ l.rate !== null ? `${signed(l.rate)}/wk` : '' }}</span>
          </template>
        </li>
      </ul>
    </section>

    <section class="card p-4">
      <div class="mb-2 flex items-baseline justify-between">
        <h2 class="font-bold">Recent records</h2>
        <button type="button" class="text-sm font-semibold text-accent" @click="$emit('navigate', 'records')">All ›</button>
      </div>
      <ul v-if="recentPrs.length" class="space-y-2">
        <li v-for="p in recentPrs" :key="p.sessionId + p.exerciseId + p.kind" class="flex items-center gap-3">
          <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/15 text-accent" aria-hidden="true">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor"><path d="M7 4h10v3a5 5 0 0 1-10 0V4zm-3 1h3v2a3 3 0 0 1-3-2zm13 0h3a3 3 0 0 1-3 2V5zM10 14h4v3h3v3H7v-3h3v-3z" /></svg>
          </span>
          <div class="min-w-0 flex-1">
            <div class="font-semibold">
              {{ exerciseName(p.exerciseId) }} {{ p.kind === 'weight' ? `${p.value} kg × all sets` : `est. 1RM ${p.value} kg` }}
            </div>
            <div class="text-xs text-muted">{{ fmtDate(p.date) }} · previous {{ p.previous }} kg</div>
          </div>
        </li>
      </ul>
      <p v-else class="text-sm text-muted">Your first records appear from your second workout on.</p>
    </section>

    <section class="card p-4">
      <h2 class="mb-2 font-bold">Training calendar</h2>
      <CalendarHeatmap :days="days" />
    </section>

    <section class="card p-4">
      <h2 class="font-bold">Weekly volume</h2>
      <p class="text-xs text-muted">Total tonnage (sets × reps × weight) per week, all lifts.</p>
      <Chart :option="volumeOption" height="11rem" class="mt-2" />
    </section>
  </div>
</template>
