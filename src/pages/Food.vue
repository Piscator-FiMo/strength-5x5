<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FoodEntry, Meal } from '../types';
import { foodEntries, weighIns } from '../db/store';
import { copyMeal, deleteFoodEntry, saveWeighIn, setEntryGrams, updateFoodEntry } from '../db/repo';
import { MEALS, ZERO, sumEntries } from '../domain/nutrition';
import { GAP_LABELS, nutritionPlan, todayKey } from '../composables/nutritionPlan';
import PageHeader from '../components/PageHeader.vue';
import DaySummary from '../components/food/DaySummary.vue';
import { dayLabel, fmt1, fmtKcal, parseNum, shiftDay } from '../components/food/format';

const route = useRoute();
const router = useRouter();

const date = computed(() => (typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : todayKey()));
function go(days: number) {
  const d = shiftDay(date.value, days);
  router.replace({ query: d === todayKey() ? {} : { date: d } });
}

const dayEntries = computed(() => foodEntries.value.filter((e) => e.date === date.value).sort((a, b) => a.loggedAt - b.loggedAt));
const yesterdayEntries = computed(() => foodEntries.value.filter((e) => e.date === shiftDay(date.value, -1)));
const eaten = computed(() => (dayEntries.value.length ? sumEntries(dayEntries.value) : ZERO));
const meals = computed(() =>
  MEALS.map((m) => {
    const entries = dayEntries.value.filter((e) => e.meal === m.id);
    return { ...m, entries, kcal: sumEntries(entries).kcal, canCopy: !entries.length && yesterdayEntries.value.some((e) => e.meal === m.id) };
  }),
);
const plan = nutritionPlan;

// weigh-in for the shown day
const weighIn = computed(() => weighIns.value.find((w) => w.date === date.value));
const weightText = ref('');
watch(weighIn, (w) => (weightText.value = w ? String(w.kg) : ''), { immediate: true });
function saveWeight() {
  const v = parseNum(weightText.value);
  void saveWeighIn(date.value, v && v > 20 && v < 400 ? v : null);
}

function add(meal: Meal) {
  router.push({ path: '/food/add', query: { date: date.value, meal } });
}

// edit sheet for one entry
const editing = ref<FoodEntry | null>(null);
const editGrams = ref('');
const editKcal = ref('');
function edit(e: FoodEntry) {
  editing.value = e;
  editGrams.value = e.grams ? String(e.grams) : '';
  editKcal.value = String(e.nutrients.kcal);
}
async function saveEdit() {
  const e = editing.value!;
  if (e.grams) {
    const g = parseNum(editGrams.value);
    if (g && g > 0 && g !== e.grams) await setEntryGrams(e, g);
  } else {
    const k = parseNum(editKcal.value);
    if (k !== undefined && k >= 0 && k !== e.nutrients.kcal) await updateFoodEntry(e.id, { nutrients: { ...e.nutrients, kcal: Math.round(k) } });
  }
  editing.value = null;
}
async function moveTo(meal: Meal) {
  await updateFoodEntry(editing.value!.id, { meal });
  editing.value = { ...editing.value!, meal };
}
async function remove() {
  await deleteFoodEntry(editing.value!.id);
  editing.value = null;
}
</script>

<template>
  <PageHeader title="Food" :subtitle="dayLabel(date)">
    <div class="flex items-center gap-1">
      <button type="button" class="btn btn-sm px-3" aria-label="Previous day" @click="go(-1)">‹</button>
      <button v-if="date !== todayKey()" type="button" class="btn btn-sm" @click="router.replace({ query: {} })">Today</button>
      <button type="button" class="btn btn-sm px-3" aria-label="Next day" @click="go(1)">›</button>
    </div>
  </PageHeader>

  <div class="mx-auto max-w-xl space-y-4 px-4">
    <section class="card p-4">
      <DaySummary :eaten="eaten" :target="plan.target" />
      <p v-if="!plan.target" class="mt-3 text-sm text-muted">
        For a daily calorie target, add {{ plan.gaps.map((g) => GAP_LABELS[g]).join(', ') }} in
        <RouterLink to="/settings#nutrition" class="text-accent">Settings</RouterLink>.
      </p>
      <p v-else-if="plan.target.floored" class="mt-3 text-xs text-muted">Target raised to a safe minimum. Consider a slower loss rate.</p>
    </section>

    <section class="card flex items-center justify-between gap-3 p-4">
      <div>
        <div class="font-semibold">Weight</div>
        <div class="text-xs text-muted">
          <template v-if="plan.kg">Trend {{ fmt1(plan.kg) }} kg<span v-if="plan.rate !== null"> · {{ plan.rate > 0 ? '+' : '' }}{{ fmt1(plan.rate) }} kg/week</span></template>
          <template v-else>Weigh in every morning for a reliable trend</template>
        </div>
      </div>
      <label class="relative">
        <input
          v-model="weightText"
          class="field tabular w-28 pr-9 text-center"
          inputmode="decimal"
          placeholder="—"
          aria-label="Weight in kg"
          @change="saveWeight"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">kg</span>
      </label>
    </section>

    <section v-for="m in meals" :key="m.id" class="card" :aria-label="m.label">
      <div class="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 class="font-bold">{{ m.label }}</h2>
        <div class="flex items-center gap-3">
          <span v-if="m.entries.length" class="tabular text-sm text-muted">{{ fmtKcal(m.kcal) }} kcal</span>
          <button type="button" class="btn btn-sm h-8 w-8 p-0 text-lg" :aria-label="`Add to ${m.label}`" @click="add(m.id)">+</button>
        </div>
      </div>
      <ul v-if="m.entries.length" class="divide-y divide-line border-t border-line">
        <li v-for="e in m.entries" :key="e.id">
          <button type="button" class="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left" @click="edit(e)">
            <div class="min-w-0">
              <div class="truncate">{{ e.name }}</div>
              <div class="tabular text-xs text-muted">
                <span v-if="e.grams">{{ e.grams }} g · </span>P {{ Math.round(e.nutrients.protein) }} · C {{ Math.round(e.nutrients.carbs) }} · F {{ Math.round(e.nutrients.fat) }}
              </div>
            </div>
            <span class="tabular shrink-0 font-semibold">{{ fmtKcal(e.nutrients.kcal) }}</span>
          </button>
        </li>
      </ul>
      <div v-else-if="m.canCopy" class="px-4 pb-3">
        <button type="button" class="text-sm font-semibold text-accent" @click="copyMeal(shiftDay(date, -1), m.id, date)">Copy from yesterday</button>
      </div>
      <div v-else class="pb-1" />
    </section>

    <RouterLink to="/food/library" class="btn w-full">Foods & recipes</RouterLink>
  </div>

  <div v-if="editing" class="fixed inset-0 z-50 flex items-end bg-black/60" @click.self="editing = null">
    <form class="pb-safe w-full rounded-t-3xl border-t border-line bg-surface" @submit.prevent="saveEdit">
      <div class="mx-auto max-w-xl space-y-4 p-5">
        <h2 class="text-xl font-bold">{{ editing.name }}</h2>
        <label v-if="editing.grams" class="block">
          <span class="label">Amount (g)</span>
          <input v-model="editGrams" class="field tabular mt-1 text-lg" inputmode="decimal" />
        </label>
        <label v-else class="block">
          <span class="label">Calories (kcal)</span>
          <input v-model="editKcal" class="field tabular mt-1 text-lg" inputmode="numeric" />
        </label>
        <div class="flex flex-wrap gap-2">
          <button v-for="m in MEALS" :key="m.id" type="button" class="chip" :aria-pressed="editing.meal === m.id" @click="moveTo(m.id)">{{ m.label }}</button>
        </div>
        <div class="flex gap-2">
          <button type="button" class="btn btn-danger flex-1" @click="remove">Delete</button>
          <button type="submit" class="btn btn-primary flex-1">Save</button>
        </div>
      </div>
    </form>
  </div>
</template>
