<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { Food, Meal } from '../types';
import { addQuickEntry, logFood } from '../db/repo';
import { MEALS, mealForTime } from '../domain/nutrition';
import { todayKey } from '../composables/nutritionPlan';
import FoodPicker from '../components/food/FoodPicker.vue';
import PortionSheet from '../components/food/PortionSheet.vue';
import { dayLabel, parseNum } from '../components/food/format';
import { takeCreatedFood } from '../components/food/pending';

const route = useRoute();
const router = useRouter();

const date = computed(() => (typeof route.query.date === 'string' ? route.query.date : todayKey()));
const meal = ref<Meal>(MEALS.some((m) => m.id === route.query.meal) ? (route.query.meal as Meal) : mealForTime(new Date()));
const mealLabel = computed(() => MEALS.find((m) => m.id === meal.value)!.label);

const picked = ref<Food | null>(null);
const added = ref<string[]>([]);

async function log(grams: number, m: Meal | undefined) {
  const f = picked.value!;
  if (m) meal.value = m;
  await logFood(f, grams, date.value, meal.value);
  added.value.push(f.name);
  picked.value = null;
}

// quick add: calories (and optionally macros) without a saved food
const quick = ref(false);
const q = ref({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
async function saveQuick() {
  const kcal = parseNum(q.value.kcal);
  if (kcal === undefined || kcal <= 0) return;
  await addQuickEntry(date.value, meal.value, q.value.name, {
    kcal,
    protein: parseNum(q.value.protein) ?? 0,
    carbs: parseNum(q.value.carbs) ?? 0,
    fat: parseNum(q.value.fat) ?? 0,
  });
  added.value.push(q.value.name.trim() || 'Quick add');
  q.value = { name: '', kcal: '', protein: '', carbs: '', fat: '' };
  quick.value = false;
}

function done() {
  router.replace({ path: '/food', query: date.value === todayKey() ? {} : { date: date.value } });
}

onMounted(() => {
  const f = takeCreatedFood();
  if (f) picked.value = f;
});
</script>

<template>
  <div class="mx-auto max-w-xl px-4 pb-10">
    <header class="pt-safe flex items-end justify-between gap-3 pb-3">
      <div class="min-w-0">
        <div class="text-sm text-muted">{{ dayLabel(date) }}</div>
        <h1 class="truncate text-2xl font-bold">Add to {{ mealLabel }}</h1>
      </div>
      <button type="button" class="btn btn-primary btn-sm" @click="done">Done</button>
    </header>

    <div class="mb-3 flex flex-wrap gap-2">
      <button v-for="m in MEALS" :key="m.id" type="button" class="chip" :aria-pressed="meal === m.id" @click="meal = m.id">{{ m.label }}</button>
    </div>

    <p v-if="added.length" class="card mb-3 border-ok/60 p-3 text-sm text-ok" role="status">
      Added {{ added[added.length - 1] }}<span v-if="added.length > 1"> ({{ added.length }} items)</span>
    </p>

    <FoodPicker @pick="picked = $event">
      <template #actions>
        <button type="button" class="btn btn-sm" @click="quick = true">Quick add kcal</button>
      </template>
    </FoodPicker>
  </div>

  <PortionSheet v-if="picked" :food="picked" :meal="meal" @confirm="log" @cancel="picked = null" />

  <div v-if="quick" class="fixed inset-0 z-50 flex items-end bg-black/60" @click.self="quick = false">
    <form class="pb-safe w-full rounded-t-3xl border-t border-line bg-surface" @submit.prevent="saveQuick">
      <div class="mx-auto max-w-xl space-y-3 p-5">
        <h2 class="text-xl font-bold">Quick add</h2>
        <p class="text-sm text-muted">For a restaurant meal or anything you only know the calories of.</p>
        <label class="block">
          <span class="label">Name (optional)</span>
          <input v-model="q.name" class="field mt-1" placeholder="e.g. Canteen lunch" />
        </label>
        <label class="block">
          <span class="label">Calories (kcal)</span>
          <input v-model="q.kcal" class="field tabular mt-1 text-lg" inputmode="numeric" aria-label="Calories" />
        </label>
        <div class="grid grid-cols-3 gap-2">
          <label><span class="label">Protein g</span><input v-model="q.protein" class="field tabular mt-1" inputmode="decimal" /></label>
          <label><span class="label">Carbs g</span><input v-model="q.carbs" class="field tabular mt-1" inputmode="decimal" /></label>
          <label><span class="label">Fat g</span><input v-model="q.fat" class="field tabular mt-1" inputmode="decimal" /></label>
        </div>
        <div class="flex gap-2">
          <button type="button" class="btn flex-1" @click="quick = false">Cancel</button>
          <button type="submit" class="btn btn-primary flex-1" :disabled="!(parseNum(q.kcal) && parseNum(q.kcal)! > 0)">Add</button>
        </div>
      </div>
    </form>
  </div>
</template>
