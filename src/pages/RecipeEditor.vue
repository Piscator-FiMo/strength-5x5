<script lang="ts">
import type { Food } from '../types';
/** Unsaved recipe drafts, kept while you create a missing ingredient in the food editor and come back. */
const drafts = new Map<string, Food>();
</script>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { foodById } from '../db/store';
import { deleteFood, saveRecipe, uid } from '../db/repo';
import { recipePer100, recipeTotals, scale } from '../domain/nutrition';
import PageHeader from '../components/PageHeader.vue';
import FoodPicker from '../components/food/FoodPicker.vue';
import PortionSheet from '../components/food/PortionSheet.vue';
import { fmt1, fmtKcal, parseNum } from '../components/food/format';
import { takeCreatedFood } from '../components/food/pending';

const props = defineProps<{ id: string }>();
const router = useRouter();

const isNew = props.id === 'new';
const existing = isNew ? undefined : foodById.value.get(props.id);
const draft = ref<Food>(
  drafts.get(props.id) ??
    (existing
      ? JSON.parse(JSON.stringify(existing))
      : { id: uid(), name: '', per100: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, source: 'recipe', useCount: 0, recipe: { ingredients: [] } }),
);
watch(draft, (d) => drafts.set(props.id, d), { deep: true });

const recipe = computed(() => draft.value.recipe!);
const totals = computed(() => recipeTotals(recipe.value, foodById.value));
const per100 = computed(() => recipePer100(recipe.value, foodById.value));
const portionG = computed(() => (recipe.value.portions && totals.value.weightG ? totals.value.weightG / recipe.value.portions : null));
const rows = computed(() =>
  recipe.value.ingredients.map((ing, i) => {
    const f = foodById.value.get(ing.foodId);
    return { i, ing, food: f, kcal: f ? scale(f.per100, ing.grams).kcal : 0 };
  }),
);

const cookedText = ref(recipe.value.cookedWeightG ? String(recipe.value.cookedWeightG) : '');
const portionsText = ref(recipe.value.portions ? String(recipe.value.portions) : '');
watch(cookedText, (t) => {
  const v = parseNum(t);
  draft.value.recipe!.cookedWeightG = v && v > 0 ? v : undefined;
});
watch(portionsText, (t) => {
  const v = parseNum(t);
  draft.value.recipe!.portions = v && v > 0 ? v : undefined;
});

// adding / editing an ingredient
const picking = ref(false);
const sheet = ref<{ food: Food; index?: number; grams?: number } | null>(null);
function onPick(f: Food) {
  picking.value = false;
  sheet.value = { food: f };
}
function editIngredient(i: number) {
  const ing = recipe.value.ingredients[i];
  const f = foodById.value.get(ing.foodId);
  if (f) sheet.value = { food: f, index: i, grams: ing.grams };
}
function confirmIngredient(grams: number) {
  const s = sheet.value!;
  if (s.index !== undefined) draft.value.recipe!.ingredients[s.index].grams = grams;
  else draft.value.recipe!.ingredients.push({ foodId: s.food.id, grams });
  sheet.value = null;
}
function removeIngredient(i: number) {
  draft.value.recipe!.ingredients.splice(i, 1);
}

const valid = computed(() => draft.value.name.trim() && recipe.value.ingredients.length > 0);

function close() {
  drafts.delete(props.id);
  if (window.history.state?.back) router.back();
  else router.replace('/food/library');
}
async function save() {
  if (!valid.value) return;
  await saveRecipe({ ...draft.value, name: draft.value.name.trim() });
  close();
}
async function remove() {
  if (!confirm(`Delete ${existing!.name}? Logged entries stay in your history.`)) return;
  await deleteFood(props.id);
  close();
}

onMounted(() => {
  const f = takeCreatedFood();
  if (f) sheet.value = { food: f };
});
</script>

<template>
  <PageHeader :title="isNew ? 'New recipe' : 'Edit recipe'">
    <button type="button" class="btn btn-sm" @click="close">Cancel</button>
  </PageHeader>
  <p v-if="!isNew && !existing && !drafts.has(id)" class="mx-auto max-w-xl px-4 text-muted">This recipe no longer exists.</p>
  <form v-else class="mx-auto max-w-xl space-y-4 px-4" @submit.prevent="save">
    <label class="card block p-4">
      <span class="label">Name</span>
      <input v-model="draft.name" class="field mt-1" placeholder="e.g. Chili con carne" aria-label="Recipe name" />
    </label>

    <section class="card">
      <div class="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 class="font-bold">Ingredients</h2>
        <span class="tabular text-sm text-muted">{{ Math.round(totals.rawWeightG) }} g raw</span>
      </div>
      <ul v-if="rows.length" class="divide-y divide-line border-t border-line">
        <li v-for="r in rows" :key="r.i" class="flex items-center gap-2 px-4 py-2.5">
          <button type="button" class="min-w-0 flex-1 text-left" @click="editIngredient(r.i)">
            <div class="truncate" :class="r.food ? '' : 'text-bad'">{{ r.food?.name ?? 'Deleted food' }}</div>
            <div class="tabular text-xs text-muted">{{ r.ing.grams }} g · {{ fmtKcal(r.kcal) }} kcal</div>
          </button>
          <button type="button" class="btn btn-sm h-8 w-8 p-0 text-muted" :aria-label="`Remove ${r.food?.name ?? 'ingredient'}`" @click="removeIngredient(r.i)">✕</button>
        </li>
      </ul>
      <div class="p-3">
        <button type="button" class="btn btn-sm w-full" @click="picking = true">+ Add ingredient</button>
      </div>
    </section>

    <section class="card space-y-3 p-4">
      <div class="grid grid-cols-2 gap-3">
        <label>
          <span class="label">Cooked weight (g)</span>
          <input v-model="cookedText" class="field tabular mt-1" inputmode="decimal" :placeholder="String(Math.round(totals.rawWeightG) || '')" aria-label="Cooked weight" />
        </label>
        <label>
          <span class="label">Portions</span>
          <input v-model="portionsText" class="field tabular mt-1" inputmode="decimal" placeholder="optional" aria-label="Portions" />
        </label>
      </div>
      <p class="text-xs text-muted">
        Weigh the finished dish (without the pot) so leftovers can be logged by weight: cooking changes the water, not the calories.
        Without it, the raw total is used.
      </p>
    </section>

    <section class="card grid grid-cols-3 gap-2 p-4 text-center">
      <div>
        <div class="label">Total</div>
        <div class="tabular font-bold">{{ fmtKcal(totals.total.kcal) }}</div>
        <div class="text-xs text-muted">kcal</div>
      </div>
      <div>
        <div class="label">Per 100 g</div>
        <div class="tabular font-bold">{{ fmtKcal(per100.kcal) }}</div>
        <div class="tabular text-xs text-muted">P {{ fmt1(per100.protein) }} · C {{ fmt1(per100.carbs) }} · F {{ fmt1(per100.fat) }}</div>
      </div>
      <div>
        <div class="label">Portion</div>
        <template v-if="portionG">
          <div class="tabular font-bold">{{ fmtKcal((per100.kcal * portionG) / 100) }}</div>
          <div class="tabular text-xs text-muted">{{ Math.round(portionG) }} g</div>
        </template>
        <div v-else class="text-muted">—</div>
      </div>
    </section>

    <div class="flex gap-2">
      <button v-if="!isNew" type="button" class="btn btn-danger flex-1" @click="remove">Delete</button>
      <button type="submit" class="btn btn-primary flex-1" :disabled="!valid">Save recipe</button>
    </div>
  </form>

  <div v-if="picking" class="fixed inset-0 z-40 overflow-y-auto bg-bg" role="dialog" aria-label="Add ingredient">
    <div class="mx-auto max-w-xl px-4 pb-10">
      <header class="pt-safe flex items-end justify-between pb-3">
        <h2 class="text-2xl font-bold">Add ingredient</h2>
        <button type="button" class="btn btn-sm" @click="picking = false">Close</button>
      </header>
      <FoodPicker :exclude-id="draft.id" @pick="onPick" />
    </div>
  </div>
  <PortionSheet
    v-if="sheet"
    :food="sheet.food"
    :grams="sheet.grams ?? sheet.food.lastGrams ?? 100"
    :confirm-label="sheet.index === undefined ? 'Add ingredient' : 'Update'"
    @confirm="confirmIngredient"
    @cancel="sheet = null"
  />
</template>
