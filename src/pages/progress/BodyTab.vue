<script setup lang="ts">
import { computed, ref } from 'vue';
import Chart from '../../components/charts/Chart.vue';
import { C, axisCommon, baseOption, timeAxis } from '../../components/charts/echarts';
import { sessions, settings, weighIns } from '../../db/store';
import { updateSettings } from '../../db/repo';
import { liftSummary } from '../../domain/metrics';
import { LEVELS, STANDARDS, bodyweightSeries, currentBodyweight, strengthLevel } from '../../domain/stats';
import { colorOf, signed, usedLifts } from './shared';

const series = computed(() => bodyweightSeries(sessions.value, weighIns.value));
const bw = computed(() => currentBodyweight(sessions.value, settings.value, weighIns.value));
const bwChange = computed(() => (series.value.length >= 2 ? series.value[series.value.length - 1].bw - series.value[0].bw : null));

const bwText = ref(settings.value.bodyweight ? String(settings.value.bodyweight) : '');
function saveBw() {
  const v = parseFloat(bwText.value.replace(',', '.'));
  return updateSettings({ bodyweight: Number.isFinite(v) && v > 0 ? v : undefined });
}
function setSex(sex: 'male' | 'female') {
  return updateSettings({ sex });
}

const option = computed(() => ({
  ...baseOption,
  legend: { show: false },
  tooltip: { ...baseOption.tooltip, valueFormatter: (v: number) => `${v} kg` },
  xAxis: timeAxis(),
  yAxis: { type: 'value', scale: true, ...axisCommon, axisLabel: { ...axisCommon.axisLabel, formatter: '{value} kg' } },
  series: [
    {
      name: 'Bodyweight',
      type: 'line',
      smooth: 0.3,
      symbolSize: 5,
      data: series.value.map((p) => [new Date(p.date).getTime(), p.bw]),
      lineStyle: { color: C.ink, width: 2 },
      itemStyle: { color: C.ink },
    },
  ],
}));

const levels = computed(() => {
  const sex = settings.value.sex;
  if (!sex || !bw.value) return [];
  return usedLifts.value
    .filter((e) => STANDARDS[sex][e.id])
    .map((e) => {
      const s = liftSummary(e.id, sessions.value);
      return { ex: e, e1rm: s.bestE1rm, lvl: strengthLevel(e.id, s.bestE1rm, bw.value!, sex)! };
    })
    .filter((x) => x.lvl);
});

/** Position on a bar where the elite threshold sits at 85%. */
function pos(ratio: number, t: number[]) {
  return Math.min(100, (ratio / (t[3] / 0.85)) * 100);
}
</script>

<template>
  <div class="space-y-4">
    <section class="card p-4">
      <div class="flex items-baseline justify-between gap-2">
        <h2 class="font-bold">Bodyweight</h2>
        <div v-if="bw" class="tabular">
          <span class="text-xl font-bold">{{ bw }}</span><span class="text-xs text-muted"> kg</span>
          <span v-if="bwChange" class="ml-1 text-sm text-muted">{{ signed(bwChange) }} kg</span>
        </div>
      </div>
      <Chart v-if="series.length >= 2" :option="option" height="11rem" class="mt-2" />
      <p v-else class="mt-1 text-sm text-muted">Weigh in on the Food tab, or enter your bodyweight when finishing a workout, to build a trend.</p>
      <div v-if="!series.length" class="mt-3 flex items-center gap-2">
        <label class="relative flex-1">
          <input v-model="bwText" class="field tabular pr-10" inputmode="decimal" placeholder="Current bodyweight" @keydown.enter="saveBw" />
          <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">kg</span>
        </label>
        <button type="button" class="btn btn-primary btn-sm" @click="saveBw">Save</button>
      </div>
    </section>

    <section class="card space-y-4 p-4">
      <div>
        <h2 class="font-bold">Relative strength</h2>
        <p class="text-xs text-muted">Best estimated 1RM ÷ bodyweight, compared with common strength standards (approximate).</p>
      </div>

      <div v-if="!settings.sex" class="rounded-xl bg-surface-2 p-3">
        <p class="mb-2 text-sm">Standards differ by sex. Which table should be used?</p>
        <div class="flex gap-2">
          <button type="button" class="btn btn-sm flex-1" @click="setSex('male')">Male</button>
          <button type="button" class="btn btn-sm flex-1" @click="setSex('female')">Female</button>
        </div>
      </div>
      <p v-else-if="!bw" class="text-sm text-muted">Add your bodyweight above to see your levels.</p>

      <div v-for="l in levels" :key="l.ex.id">
        <div class="mb-1 flex items-baseline justify-between gap-2">
          <span class="flex items-center gap-2 font-semibold">
            <span class="h-2.5 w-2.5 rounded-full" :style="{ background: colorOf(l.ex.id) }" />{{ l.ex.name }}
          </span>
          <span class="tabular text-sm">
            <b>{{ l.lvl.ratio.toFixed(2) }}×</b> <span class="text-muted">BW · {{ Math.round(l.e1rm) }} kg</span>
          </span>
        </div>
        <div class="relative h-3 rounded-full bg-surface-2">
          <div class="h-full rounded-full bg-accent" :style="{ width: `${pos(l.lvl.ratio, l.lvl.thresholds)}%` }" />
          <span
            v-for="(t, i) in l.lvl.thresholds"
            :key="i"
            class="absolute top-0 h-full w-0.5 bg-bg"
            :style="{ left: `${pos(t, l.lvl.thresholds)}%` }"
          />
        </div>
        <div class="relative mt-0.5 h-3 text-[10px] text-muted">
          <span
            v-for="(t, i) in l.lvl.thresholds"
            :key="i"
            class="absolute -translate-x-1/2 whitespace-nowrap"
            :class="i + 1 <= l.lvl.level ? 'text-ink' : ''"
            :style="{ left: `${pos(t, l.lvl.thresholds)}%` }"
          >
            {{ LEVELS[i + 1].slice(0, 5) }}
          </span>
        </div>
        <p class="mt-1 text-xs">
          <span class="font-semibold text-accent">{{ l.lvl.label }}</span>
          <span v-if="l.lvl.next" class="text-muted"> · +{{ l.lvl.next.kg }} kg est. 1RM to {{ l.lvl.next.label }}</span>
        </p>
      </div>
      <p v-if="settings.sex" class="text-[11px] text-muted">
        Using the {{ settings.sex }} table ·
        <button type="button" class="underline" @click="setSex(settings.sex === 'male' ? 'female' : 'male')">switch</button>
      </p>
    </section>
  </div>
</template>
