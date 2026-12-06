<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { Food } from '../../types';
import { foods } from '../../db/store';
import { ensureFood, findFoodByBarcode } from '../../db/repo';
import { searchFoods } from '../../domain/nutrition';
import { OffError, lookupBarcode, searchProducts } from '../../data/openFoodFacts';
import FoodRow from './FoodRow.vue';

const BarcodeScanner = defineAsyncComponent(() => import('./BarcodeScanner.vue'));

const props = withDefaults(defineProps<{ excludeId?: string; showRecipes?: boolean }>(), { showRecipes: true });
const emit = defineEmits<{ pick: [food: Food] }>();
const router = useRouter();

type Tab = 'recent' | 'favorites' | 'recipes' | 'mine';
const tab = ref<Tab>(foods.value.some((f) => f.lastUsedAt) ? 'recent' : 'mine');
const query = ref('');
const online = ref<Food[] | null>(null);
const onlineQuery = ref('');
const busy = ref(false);
const error = ref('');
const notFound = ref<string | null>(null);
const scanning = ref(false);

const pool = computed(() => foods.value.filter((f) => f.id !== props.excludeId && (props.showRecipes || f.source !== 'recipe')));
const tabs = computed(() => {
  const t: { id: Tab; label: string }[] = [
    { id: 'recent', label: 'Recent' },
    { id: 'favorites', label: 'Favorites' },
  ];
  if (props.showRecipes) t.push({ id: 'recipes', label: 'Recipes' });
  t.push({ id: 'mine', label: 'All foods' });
  return t;
});

const list = computed(() => {
  if (query.value.trim()) return searchFoods(pool.value, query.value).slice(0, 50);
  const all = pool.value;
  switch (tab.value) {
    case 'recent':
      return all.filter((f) => f.lastUsedAt).sort((a, b) => b.lastUsedAt! - a.lastUsedAt!).slice(0, 30);
    case 'favorites':
      return all.filter((f) => f.favorite).sort((a, b) => a.name.localeCompare(b.name));
    case 'recipes':
      return all.filter((f) => f.source === 'recipe').sort((a, b) => a.name.localeCompare(b.name));
    default:
      return [...all].sort((a, b) => a.name.localeCompare(b.name));
  }
});

const emptyText = computed(() => {
  if (query.value.trim()) return 'Nothing saved matches. Search Open Food Facts or create the food.';
  return {
    recent: 'Foods you log show up here.',
    favorites: 'Star a food in its editor to keep it here.',
    recipes: 'No recipes yet. Weigh a dish once, save it as a recipe and reuse it.',
    mine: 'No foods yet. Scan a barcode, search online or create one.',
  }[tab.value];
});

let ctrl: AbortController | null = null;
async function searchOnline() {
  const q = query.value.trim();
  if (!q || busy.value) return;
  ctrl?.abort();
  ctrl = new AbortController();
  busy.value = true;
  error.value = '';
  try {
    online.value = await searchProducts(q, ctrl.signal);
    onlineQuery.value = q;
  } catch (e) {
    if ((e as Error).name !== 'AbortError') error.value = e instanceof OffError ? e.message : 'Search failed.';
  } finally {
    busy.value = false;
  }
}

async function pickOnline(f: Food) {
  emit('pick', await ensureFood(f));
}

async function onBarcode(code: string) {
  scanning.value = false;
  notFound.value = null;
  error.value = '';
  const local = await findFoodByBarcode(code);
  if (local) return emit('pick', local);
  busy.value = true;
  try {
    const f = await lookupBarcode(code);
    if (f) emit('pick', await ensureFood(f));
    else notFound.value = code;
  } catch (e) {
    error.value = e instanceof OffError ? e.message : 'Lookup failed.';
    notFound.value = code;
  } finally {
    busy.value = false;
  }
}

function createFood(barcode?: string) {
  const q: Record<string, string> = { pick: '1' };
  if (barcode) q.barcode = barcode;
  else if (query.value.trim()) q.name = query.value.trim();
  router.push({ path: '/food/edit/new', query: q });
}
</script>

<template>
  <div class="space-y-3">
    <form class="flex gap-2" @submit.prevent="searchOnline">
      <input
        v-model="query"
        class="field flex-1"
        type="search"
        enterkeyhint="search"
        placeholder="Search foods"
        aria-label="Search foods"
        @input="online = null"
      />
      <button type="button" class="btn px-3" aria-label="Scan barcode" @click="scanning = true">
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M7 8v8M10 8v8M13 8v8M17 8v8" />
        </svg>
      </button>
    </form>

    <nav v-if="!query.trim()" class="flex gap-2 overflow-x-auto">
      <button v-for="t in tabs" :key="t.id" type="button" class="chip shrink-0" :aria-pressed="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
    </nav>

    <p v-if="busy" class="text-sm text-muted">Looking up…</p>
    <p v-if="error" class="rounded-xl bg-bad/15 p-3 text-sm text-bad">{{ error }}</p>
    <div v-if="notFound" class="card space-y-2 p-4 text-sm">
      <p>Barcode <span class="tabular font-semibold">{{ notFound }}</span> was not found with nutrition data.</p>
      <button type="button" class="btn btn-sm w-full" @click="createFood(notFound)">Create food with this barcode</button>
    </div>

    <ul class="card divide-y divide-line" :class="list.length ? '' : 'hidden'">
      <li v-for="f in list" :key="f.id">
        <button type="button" class="flex w-full px-4 py-3 text-left" @click="emit('pick', f)"><FoodRow :food="f" /></button>
      </li>
    </ul>
    <p v-if="!list.length && !online" class="px-1 text-sm text-muted">{{ emptyText }}</p>

    <template v-if="query.trim()">
      <button v-if="onlineQuery !== query.trim() || !online" type="button" class="btn w-full" :disabled="busy" @click="searchOnline">
        Search Open Food Facts for “{{ query.trim() }}”
      </button>
      <template v-if="online">
        <h3 class="label px-1">Open Food Facts</h3>
        <ul v-if="online.length" class="card divide-y divide-line">
          <li v-for="f in online" :key="f.id">
            <button type="button" class="flex w-full px-4 py-3 text-left" @click="pickOnline(f)"><FoodRow :food="f" /></button>
          </li>
        </ul>
        <p v-else class="px-1 text-sm text-muted">No products with nutrition data found.</p>
      </template>
    </template>

    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="btn btn-sm" @click="createFood()">+ New food</button>
      <slot name="actions" />
    </div>
    <p class="px-1 text-xs text-muted">Online search and barcodes use Open Food Facts: only the search words or barcode are sent.</p>

    <BarcodeScanner v-if="scanning" @detected="onBarcode" @close="scanning = false" />
  </div>
</template>
