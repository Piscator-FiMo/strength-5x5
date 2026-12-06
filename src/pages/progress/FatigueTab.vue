<script setup lang="ts">
import { computed } from 'vue';
import Chart from '../../components/charts/Chart.vue';
import { C, axisCommon, baseOption } from '../../components/charts/echarts';
import { exercises, program, sessions } from '../../db/store';
import { readiness, weeklyAcwr } from '../../domain/fatigue';
import { cycleSummaries, mesoInfo } from '../../domain/mesocycle';
import { parseIsoDate } from '../../domain/util';
import ReadinessBadge from '../../components/ReadinessBadge.vue';

const ready = computed(() => readiness(sessions.value));
const acwr = computed(() => weeklyAcwr(sessions.value).slice(-16));
const fmtWeek = (w: string) => parseIsoDate(w).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

const acwrOption = computed(() => ({
  ...baseOption,
  legend: { show: false },
  xAxis: { type: 'category', data: acwr.value.map((p) => fmtWeek(p.week)), ...axisCommon, splitLine: { show: false } },
  yAxis: { type: 'value', min: 0, max: (v: { max: number }) => Math.max(2, Math.ceil(v.max * 10) / 10), ...axisCommon },
  series: [
    {
      name: 'ACWR',
      type: 'line',
      data: acwr.value.map((p) => (p.acwr === null ? null : Math.round(p.acwr * 100) / 100)),
      symbolSize: 6,
      lineStyle: { color: C.ink, width: 2 },
      itemStyle: { color: C.ink },
      markArea: {
        silent: true,
        data: [
          [{ yAxis: 0.8, itemStyle: { color: 'rgba(47,191,113,0.10)' } }, { yAxis: 1.3 }],
          [{ yAxis: 1.5, itemStyle: { color: 'rgba(239,83,80,0.10)' } }, { yAxis: 10 }],
        ],
      },
    },
  ],
}));

const cycles = computed(() => cycleSummaries(program.value, sessions.value, exercises.value).reverse());
const currentMeso = computed(() => mesoInfo(program.value));
</script>

<template>
  <div class="space-y-4">
    <section class="card space-y-3 p-4">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="font-bold">Fatigue</h2>
          <p class="text-xs text-muted">
            Acute:chronic workload ratio: this week's volume vs. your 4-week average. Green band (0.8–1.3) is the sweet spot; above 1.5 raises fatigue and injury risk.
          </p>
        </div>
        <ReadinessBadge :r="ready" class="shrink-0" />
      </div>
      <ul v-if="ready.factors.length" class="list-inside list-disc text-sm text-muted">
        <li v-for="f in ready.factors" :key="f">{{ f }}</li>
      </ul>
      <Chart v-if="acwr.some((p) => p.acwr !== null)" :option="acwrOption" height="11rem" />
      <p v-else class="text-sm text-muted">Needs 3+ weeks of data.</p>
    </section>

    <section class="card p-4">
      <h2 class="font-bold">Mesocycles</h2>
      <p class="mb-3 text-xs text-muted">
        Currently cycle {{ currentMeso.cycle }}, week {{ currentMeso.week }}/{{ currentMeso.totalWeeks }}. Weight change per lift (excluding deload sessions).
      </p>
      <div v-for="c in cycles" :key="c.cycle" class="border-t border-line py-3 first:border-t-0 first:pt-0">
        <div class="flex items-baseline justify-between">
          <div class="font-semibold">Cycle {{ c.cycle }}</div>
          <div class="tabular text-xs text-muted">from {{ c.start.toLocaleDateString() }} · {{ c.sessions }} sessions · {{ (c.tonnage / 1000).toFixed(1) }} t</div>
        </div>
        <div class="tabular mt-1 grid grid-cols-[1fr_auto_auto] gap-x-3 text-sm">
          <template v-for="l in c.lifts" :key="l.exerciseId">
            <span>{{ l.name }}</span>
            <span class="text-muted">{{ l.from }} → {{ l.to }} kg</span>
            <span :class="l.to > l.from ? 'text-ok' : l.to < l.from ? 'text-bad' : 'text-muted'">
              {{ l.to - l.from > 0 ? '+' : '' }}{{ +(l.to - l.from).toFixed(2) }}
            </span>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>
