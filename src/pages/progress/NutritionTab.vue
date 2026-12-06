<script setup lang="ts">
import { computed, ref } from 'vue';
import Chart from '../../components/charts/Chart.vue';
import { C, axisCommon, baseOption, timeAxis } from '../../components/charts/echarts';
import StatTile from '../../components/StatTile.vue';
import { foodEntries } from '../../db/store';
import { nutritionPlan, todayKey } from '../../composables/nutritionPlan';
import { MIN_LOGGED_KCAL } from '../../domain/nutrition';
import { DAY_MS, parseIsoDate, weekKey } from '../../domain/util';
import { fmtKcal, shiftDay } from '../../components/food/format';
import { fmtDate, signed } from './shared';

const plan = nutritionPlan;
const RANGES = [
  { days: 30, label: '30 d' },
  { days: 90, label: '90 d' },
  { days: 180, label: '6 m' },
];
const range = ref(90);
const fromKey = computed(() => shiftDay(todayKey(), -range.value));
const t = (date: string) => parseIsoDate(date).getTime() + 12 * 3600_000;

const trendIn = computed(() => plan.value.trend.filter((p) => p.date >= fromKey.value));
const startKg = computed(() => trendIn.value[0]?.trend ?? null);
const goal = computed(() => plan.value.profile.goalWeightKg);

const weightOption = computed(() => {
  const pts = trendIn.value;
  const last = pts[pts.length - 1];
  const rate = plan.value.rate;
  const projection =
    last && rate && goal.value && Math.sign(goal.value - last.trend) === Math.sign(rate) && plan.value.goalDate
      ? [
          [t(last.date), last.trend],
          [plan.value.goalDate.getTime(), goal.value],
        ]
      : null;
  return {
    ...baseOption,
    tooltip: { ...baseOption.tooltip, valueFormatter: (v: number) => (typeof v === 'number' ? `${v.toFixed(1)} kg` : '') },
    xAxis: timeAxis(),
    yAxis: { type: 'value', scale: true, ...axisCommon, axisLabel: { ...axisCommon.axisLabel, formatter: '{value} kg' } },
    series: [
      {
        name: 'Weigh-in',
        type: 'scatter',
        symbolSize: 5,
        data: pts.filter((p) => p.kg !== undefined).map((p) => [t(p.date), p.kg]),
        itemStyle: { color: C.muted, opacity: 0.7 },
      },
      {
        name: 'Trend',
        type: 'line',
        symbol: 'none',
        smooth: 0.2,
        data: pts.map((p) => [t(p.date), Math.round(p.trend * 10) / 10]),
        lineStyle: { color: C.ink, width: 2.5 },
        itemStyle: { color: C.ink },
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
      ...(projection
        ? [{ name: 'Projection', type: 'line', symbol: 'none', data: projection, lineStyle: { color: C.accent, type: 'dashed', width: 1.5 }, itemStyle: { color: C.accent } }]
        : []),
    ],
  };
});

/** Logged days in range (today excluded from averages: it's still in progress). */
const days = computed(() =>
  [...plan.value.totals.entries()]
    .filter(([d]) => d >= fromKey.value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, n]) => ({ date, ...n })),
);
const complete = computed(() => days.value.filter((d) => d.date < todayKey() && d.kcal >= MIN_LOGGED_KCAL));
const target = computed(() => plan.value.target);

const intakeOption = computed(() => ({
  ...baseOption,
  legend: { show: false },
  tooltip: { ...baseOption.tooltip, valueFormatter: (v: number) => `${fmtKcal(v)} kcal` },
  xAxis: timeAxis(),
  yAxis: { type: 'value', ...axisCommon },
  series: [
    {
      name: 'Eaten',
      type: 'bar',
      barMaxWidth: 10,
      data: days.value.map((d) => ({
        value: [t(d.date), Math.round(d.kcal)],
        itemStyle: { color: target.value && d.kcal > target.value.kcal * 1.05 ? C.bad : C.accent, borderRadius: [3, 3, 0, 0] },
      })),
      markLine: target.value
        ? {
            silent: true,
            symbol: 'none',
            lineStyle: { color: C.ink, type: 'dashed', width: 1 },
            label: { formatter: `Target ${target.value.kcal}`, color: C.ink, position: 'insideEndTop' },
            data: [{ yAxis: target.value.kcal }],
          }
        : undefined,
    },
  ],
}));

const weekly = computed(() => {
  const m = new Map<string, { n: number; kcal: number; protein: number; carbs: number; fat: number }>();
  for (const d of complete.value) {
    const k = weekKey(parseIsoDate(d.date));
    const w = m.get(k) ?? { n: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 };
    w.n += 1;
    w.kcal += d.kcal;
    w.protein += d.protein;
    w.carbs += d.carbs;
    w.fat += d.fat;
    m.set(k, w);
  }
  return [...m.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 8)
    .map(([week, w]) => ({ week, days: w.n, kcal: w.kcal / w.n, protein: w.protein / w.n, carbs: w.carbs / w.n, fat: w.fat / w.n }));
});

const avgKcal = computed(() => (complete.value.length ? complete.value.reduce((a, d) => a + d.kcal, 0) / complete.value.length : null));
const loggedShare = computed(() => {
  const span = Math.min(range.value, Math.round((Date.now() - (days.value.length ? parseIsoDate(days.value[0].date).getTime() : Date.now())) / DAY_MS));
  return span > 0 ? complete.value.length / span : null;
});
const tdeeSource = computed(() => {
  const e = plan.value.tdee;
  if (!e) return '';
  if (e.source === 'formula') return 'Formula estimate. Log food and weigh in for a week to start learning your real value.';
  if (e.source === 'blend') return `Learning from ${e.adaptive!.days} logged days (${Math.round(e.confidence * 100)}% measured).`;
  return `Measured from ${e.adaptive!.days} logged days over the last 4 weeks.`;
});
const hasData = computed(() => trendIn.value.length > 0 || days.value.length > 0);
</script>

<template>
  <div class="space-y-4">
    <div class="flex gap-2">
      <button v-for="r in RANGES" :key="r.days" type="button" class="chip" :aria-pressed="range === r.days" @click="range = r.days">{{ r.label }}</button>
    </div>

    <p v-if="!hasData" class="card p-4 text-sm text-muted">
      Log food and weigh in on the <RouterLink to="/food" class="text-accent">Food</RouterLink> tab to see your intake, weight trend and maintenance
      estimate here.
    </p>

    <template v-else>
      <div class="grid grid-cols-3 gap-2">
        <StatTile
          label="Trend"
          :value="plan.kg ? plan.kg.toFixed(1) : '—'"
          unit="kg"
          :sub="startKg && plan.kg ? `${signed(plan.kg - startKg)} kg in range` : undefined"
        />
        <StatTile
          label="Rate"
          :value="plan.rate !== null ? signed(plan.rate, 2) : '—'"
          unit="kg/wk"
          :tone="plan.rate !== null && plan.rate < 0 ? 'ok' : undefined"
        />
        <StatTile label="Goal" :value="goal ?? '—'" :unit="goal ? 'kg' : undefined" :sub="plan.goalDate ? `≈ ${fmtDate(plan.goalDate)}` : goal ? 'no ETA yet' : 'set in Settings'" />
      </div>

      <section v-if="trendIn.length" class="card p-4">
        <h2 class="font-bold">Weight</h2>
        <p class="text-xs text-muted">Dots: daily weigh-ins · line: smoothed trend (daily swings are mostly water)</p>
        <Chart v-if="trendIn.length >= 2" :option="weightOption" height="13rem" class="mt-2" />
      </section>

      <section class="card p-4">
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="font-bold">Calories</h2>
          <span v-if="avgKcal" class="tabular text-sm text-muted">avg {{ fmtKcal(avgKcal) }} kcal/day</span>
        </div>
        <p v-if="loggedShare !== null" class="text-xs text-muted">{{ complete.length }} complete days logged ({{ Math.round(loggedShare * 100) }}%)</p>
        <Chart v-if="days.length" :option="intakeOption" height="11rem" class="mt-2" />
      </section>

      <section v-if="plan.tdee" class="card p-4">
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="font-bold">Maintenance</h2>
          <span class="tabular text-xl font-bold">{{ fmtKcal(plan.tdee.tdee) }}<span class="text-xs text-muted"> kcal</span></span>
        </div>
        <p class="text-xs text-muted">{{ tdeeSource }}</p>
        <div v-if="plan.tdee.formula && plan.tdee.adaptive" class="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div class="rounded-xl bg-surface-2 p-2">
            <div class="label">Formula</div>
            <div class="tabular font-semibold">{{ fmtKcal(plan.tdee.formula) }} kcal</div>
          </div>
          <div class="rounded-xl bg-surface-2 p-2">
            <div class="label">Measured</div>
            <div class="tabular font-semibold">{{ fmtKcal(plan.tdee.adaptive.tdee) }} kcal</div>
          </div>
        </div>
      </section>

      <section v-if="weekly.length" class="card p-4">
        <h2 class="mb-2 font-bold">Weekly averages</h2>
        <table class="tabular w-full text-sm">
          <thead class="text-left text-xs text-muted">
            <tr>
              <th class="pb-1 font-semibold">Week</th>
              <th class="pb-1 text-right font-semibold">kcal</th>
              <th class="pb-1 text-right font-semibold">P</th>
              <th class="pb-1 text-right font-semibold">C</th>
              <th class="pb-1 text-right font-semibold">F</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            <tr v-for="w in weekly" :key="w.week">
              <td class="py-1.5">{{ fmtDate(parseIsoDate(w.week)) }} <span class="text-xs text-muted">· {{ w.days }} d</span></td>
              <td class="py-1.5 text-right font-semibold">{{ fmtKcal(w.kcal) }}</td>
              <td class="py-1.5 text-right">{{ Math.round(w.protein) }}</td>
              <td class="py-1.5 text-right">{{ Math.round(w.carbs) }}</td>
              <td class="py-1.5 text-right">{{ Math.round(w.fat) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
    <p v-if="foodEntries.length === 0 && hasData" class="px-1 text-xs text-muted">Weights come from weigh-ins and from workouts where you entered your bodyweight.</p>
  </div>
</template>
