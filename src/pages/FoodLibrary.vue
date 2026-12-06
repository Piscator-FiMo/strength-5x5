<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Food } from '../types';
import { foods } from '../db/store';
import { setFavorite } from '../db/repo';
import { searchFoods } from '../domain/nutrition';
import PageHeader from '../components/PageHeader.vue';
import FoodRow from '../components/food/FoodRow.vue';

const tab = ref<'recipes' | 'foods'>('recipes');
const query = ref('');

const list = computed(() => {
  const pool = foods.value.filter((f) => (tab.value === 'recipes' ? f.source === 'recipe' : f.source !== 'recipe'));
  return query.value.trim() ? searchFoods(pool, query.value) : [...pool].sort((a, b) => a.name.localeCompare(b.name));
});
const editPath = (f: Food) => (f.source === 'recipe' ? `/food/recipe/${f.id}` : `/food/edit/${f.id}`);
</script>

<template>
  <PageHeader title="Foods & recipes" back="/food" />
  <div class="mx-auto max-w-xl space-y-3 px-4">
    <div class="grid grid-cols-2 gap-2">
      <RouterLink to="/food/recipe/new" class="btn btn-primary btn-sm">+ New recipe</RouterLink>
      <RouterLink to="/food/edit/new" class="btn btn-sm">+ New food</RouterLink>
    </div>
    <div class="flex gap-2">
      <button type="button" class="chip" :aria-pressed="tab === 'recipes'" @click="tab = 'recipes'">Recipes</button>
      <button type="button" class="chip" :aria-pressed="tab === 'foods'" @click="tab = 'foods'">Foods</button>
    </div>
    <input v-model="query" class="field" type="search" placeholder="Search" aria-label="Search library" />
    <ul v-if="list.length" class="card divide-y divide-line">
      <li v-for="f in list" :key="f.id" class="flex items-center">
        <RouterLink :to="editPath(f)" class="flex min-w-0 flex-1 py-3 pl-4"><FoodRow :food="f" hide-favorite /></RouterLink>
        <button
          type="button"
          class="px-4 py-3 text-lg"
          :class="f.favorite ? 'text-accent' : 'text-muted'"
          :aria-label="f.favorite ? `Unfavorite ${f.name}` : `Favorite ${f.name}`"
          :aria-pressed="!!f.favorite"
          @click="setFavorite(f, !f.favorite)"
        >
          {{ f.favorite ? '★' : '☆' }}
        </button>
      </li>
    </ul>
    <p v-else class="card p-4 text-sm text-muted">
      <template v-if="tab === 'recipes'">
        Weigh the ingredients of a dish once, save it as a recipe, and log portions of it from then on.
      </template>
      <template v-else>Foods you scan, find online or create appear here.</template>
    </p>
  </div>
</template>
