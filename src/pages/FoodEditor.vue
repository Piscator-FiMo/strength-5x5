<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { Food } from '../types';
import { foodById, foods } from '../db/store';
import { deleteFood, saveFood, uid } from '../db/repo';
import PageHeader from '../components/PageHeader.vue';
import { fmt1, parseNum } from '../components/food/format';
import { createdFood } from '../components/food/pending';

const props = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();

const isNew = props.id === 'new';
const existing = isNew ? undefined : foodById.value.get(props.id);
const str = (v: number | undefined) => (v === undefined ? '' : String(v));

const form = ref({
  name: existing?.name ?? (typeof route.query.name === 'string' ? route.query.name : ''),
  brand: existing?.brand ?? '',
  barcode: existing?.barcode ?? (typeof route.query.barcode === 'string' ? route.query.barcode : ''),
  kcal: str(existing?.per100.kcal),
  protein: str(existing?.per100.protein),
  carbs: str(existing?.per100.carbs),
  fat: str(existing?.per100.fat),
  servingG: str(existing?.servingG),
  favorite: existing?.favorite ?? false,
});
/** values typed per 100 g or per serving (converted on save) */
const basis = ref<'100g' | 'serving'>('100g');

const serving = computed(() => parseNum(form.value.servingG));
const factor = computed(() => (basis.value === 'serving' && serving.value ? 100 / serving.value : 1));
const per100 = computed(() => ({
  kcal: (parseNum(form.value.kcal) ?? 0) * factor.value,
  protein: (parseNum(form.value.protein) ?? 0) * factor.value,
  carbs: (parseNum(form.value.carbs) ?? 0) * factor.value,
  fat: (parseNum(form.value.fat) ?? 0) * factor.value,
}));
/** energy from macros (4/4/9 kcal per g) far from the label usually means a typo */
const mismatch = computed(() => {
  const p = per100.value;
  const fromMacros = p.protein * 4 + p.carbs * 4 + p.fat * 9;
  return p.kcal > 0 && fromMacros > 0 && Math.abs(fromMacros - p.kcal) / p.kcal > 0.25 ? Math.round(fromMacros) : null;
});
const usedIn = computed(() => (isNew ? [] : foods.value.filter((f) => f.recipe?.ingredients.some((i) => i.foodId === props.id))));
const valid = computed(() => form.value.name.trim() && parseNum(form.value.kcal) !== undefined && (basis.value === '100g' || !!serving.value));

function goBack() {
  if (window.history.state?.back) router.back();
  else router.replace('/food/library');
}

async function save() {
  if (!valid.value) return;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const p = per100.value;
  const f: Food = {
    ...(existing ?? { id: uid(), source: 'custom' as const, useCount: 0 }),
    name: form.value.name.trim(),
    brand: form.value.brand.trim() || undefined,
    barcode: form.value.barcode.replace(/\D/g, '') || undefined,
    per100: { kcal: Math.round(p.kcal), protein: r1(p.protein), carbs: r1(p.carbs), fat: r1(p.fat) },
    servingG: serving.value && serving.value > 0 ? serving.value : undefined,
    favorite: form.value.favorite || undefined,
  };
  await saveFood(f);
  if (isNew && route.query.pick === '1') createdFood.value = f;
  goBack();
}

async function remove() {
  const msg = usedIn.value.length
    ? `${existing!.name} is used in ${usedIn.value.map((f) => f.name).join(', ')}. Delete anyway? Those recipes lose this ingredient.`
    : `Delete ${existing!.name}? Logged entries stay in your history.`;
  if (!confirm(msg)) return;
  await deleteFood(props.id);
  goBack();
}
</script>

<template>
  <PageHeader :title="isNew ? 'New food' : 'Edit food'" :subtitle="existing?.source === 'off' ? 'From Open Food Facts' : undefined">
    <button type="button" class="btn btn-sm" @click="goBack">Cancel</button>
  </PageHeader>
  <p v-if="!isNew && !existing" class="mx-auto max-w-xl px-4 text-muted">This food no longer exists.</p>
  <form v-else class="mx-auto max-w-xl space-y-4 px-4" @submit.prevent="save">
    <div class="card space-y-3 p-4">
      <label class="block">
        <span class="label">Name</span>
        <input v-model="form.name" class="field mt-1" placeholder="e.g. Rolled oats" aria-label="Name" />
      </label>
      <div class="grid grid-cols-2 gap-3">
        <label>
          <span class="label">Brand</span>
          <input v-model="form.brand" class="field mt-1" placeholder="optional" />
        </label>
        <label>
          <span class="label">Barcode</span>
          <input v-model="form.barcode" class="field tabular mt-1" inputmode="numeric" placeholder="optional" />
        </label>
      </div>
      <label class="block">
        <span class="label">Serving size (g)</span>
        <input v-model="form.servingG" class="field tabular mt-1" inputmode="decimal" placeholder="optional, e.g. 40" aria-label="Serving size" />
      </label>
    </div>

    <div class="card space-y-3 p-4">
      <div class="flex items-center justify-between gap-2">
        <span class="label">Nutrition values</span>
        <div class="flex gap-1">
          <button type="button" class="chip" :aria-pressed="basis === '100g'" @click="basis = '100g'">per 100 g</button>
          <button type="button" class="chip" :aria-pressed="basis === 'serving'" :disabled="!serving" @click="basis = 'serving'">per serving</button>
        </div>
      </div>
      <label class="block">
        <span class="label">Calories (kcal)</span>
        <input v-model="form.kcal" class="field tabular mt-1 text-lg" inputmode="decimal" aria-label="Calories" />
      </label>
      <div class="grid grid-cols-3 gap-2">
        <label><span class="label">Protein g</span><input v-model="form.protein" class="field tabular mt-1" inputmode="decimal" aria-label="Protein" /></label>
        <label><span class="label">Carbs g</span><input v-model="form.carbs" class="field tabular mt-1" inputmode="decimal" aria-label="Carbs" /></label>
        <label><span class="label">Fat g</span><input v-model="form.fat" class="field tabular mt-1" inputmode="decimal" aria-label="Fat" /></label>
      </div>
      <p v-if="basis === 'serving' && serving" class="text-xs text-muted">
        Saved per 100 g: {{ Math.round(per100.kcal) }} kcal · P {{ fmt1(per100.protein) }} · C {{ fmt1(per100.carbs) }} · F {{ fmt1(per100.fat) }}
      </p>
      <p v-if="mismatch" class="rounded-xl bg-warn/15 p-3 text-xs text-warn">
        The macros add up to about {{ mismatch }} kcal per 100 g. Check the values for a typo.
      </p>
    </div>

    <label class="card flex items-center gap-3 p-4">
      <input v-model="form.favorite" type="checkbox" class="h-5 w-5 accent-amber-500" />
      Favorite
    </label>

    <div class="flex gap-2">
      <button v-if="!isNew" type="button" class="btn btn-danger flex-1" @click="remove">Delete</button>
      <button type="submit" class="btn btn-primary flex-1" :disabled="!valid">Save</button>
    </div>
  </form>
</template>
