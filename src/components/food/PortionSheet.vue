<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { Food, Meal } from '../../types';
import { MEALS, scale } from '../../domain/nutrition';
import { fmt1, fmtKcal, parseNum } from './format';

const props = defineProps<{ food: Food; grams?: number; meal?: Meal; confirmLabel?: string }>();
const emit = defineEmits<{ confirm: [grams: number, meal: Meal | undefined]; cancel: [] }>();

const isRecipe = computed(() => props.food.source === 'recipe');
const start = props.grams ?? props.food.lastGrams ?? props.food.servingG ?? 100;
const text = ref(String(Math.round(start * 10) / 10));
const meal = ref<Meal | undefined>(props.meal);
const input = ref<HTMLInputElement>();

const grams = computed(() => parseNum(text.value) ?? 0);
const n = computed(() => scale(props.food.per100, grams.value));
const serving = computed(() => props.food.servingG);
const quick = computed(() => {
  const s = serving.value;
  const unit = isRecipe.value ? 'portion' : 'serving';
  if (s) return [
    { label: `½ ${unit}`, g: s / 2 },
    { label: `1 ${unit}`, g: s },
    { label: `2 ${unit}s`, g: s * 2 },
  ];
  return [50, 100, 150, 200].map((g) => ({ label: `${g} g`, g }));
});

function setG(g: number) {
  text.value = String(Math.round(g * 10) / 10);
}
function confirm() {
  if (grams.value > 0) emit('confirm', Math.round(grams.value * 10) / 10, meal.value);
}
onMounted(() => input.value?.select());
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-end bg-black/60" @click.self="emit('cancel')">
    <form class="pb-safe w-full rounded-t-3xl border-t border-line bg-surface" @submit.prevent="confirm">
      <div class="mx-auto max-w-xl space-y-4 p-5">
        <div>
          <h2 class="text-xl font-bold">{{ food.name }}</h2>
          <p class="text-sm text-muted">
            <span v-if="food.brand">{{ food.brand }} · </span>{{ fmtKcal(food.per100.kcal) }} kcal per 100 g
            <span v-if="serving"> · {{ isRecipe ? 'portion' : 'serving' }} {{ Math.round(serving) }} g</span>
          </p>
        </div>

        <div v-if="meal" class="flex flex-wrap gap-2">
          <button v-for="m in MEALS" :key="m.id" type="button" class="chip" :aria-pressed="meal === m.id" @click="meal = m.id">{{ m.label }}</button>
        </div>

        <div class="flex items-center gap-3">
          <label class="relative flex-1">
            <input
              ref="input"
              v-model="text"
              class="field tabular py-3 pr-10 text-center text-2xl font-bold"
              inputmode="decimal"
              aria-label="Amount in grams"
            />
            <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">g</span>
          </label>
          <div class="tabular w-28 text-right">
            <div class="text-2xl font-bold">{{ fmtKcal(n.kcal) }}</div>
            <div class="text-xs text-muted">kcal</div>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button v-for="q in quick" :key="q.label" type="button" class="chip tabular" @click="setG(q.g)">{{ q.label }}</button>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center text-sm">
          <div class="rounded-xl bg-surface-2 p-2"><div class="label">Protein</div><div class="tabular font-bold">{{ fmt1(n.protein) }} g</div></div>
          <div class="rounded-xl bg-surface-2 p-2"><div class="label">Carbs</div><div class="tabular font-bold">{{ fmt1(n.carbs) }} g</div></div>
          <div class="rounded-xl bg-surface-2 p-2"><div class="label">Fat</div><div class="tabular font-bold">{{ fmt1(n.fat) }} g</div></div>
        </div>
        <div class="flex gap-2">
          <button type="button" class="btn flex-1" @click="emit('cancel')">Cancel</button>
          <button type="submit" class="btn btn-primary flex-1" :disabled="!(grams > 0)">{{ confirmLabel ?? 'Add' }}</button>
        </div>
      </div>
    </form>
  </div>
</template>
