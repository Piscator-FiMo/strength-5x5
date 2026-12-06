<script setup lang="ts">
import type { Food } from '../../types';
import { fmtKcal } from './format';

defineProps<{ food: Food; hideFavorite?: boolean }>();
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
    <div class="min-w-0">
      <div class="truncate font-semibold">
        <span v-if="food.favorite && !hideFavorite" class="text-accent" aria-label="Favorite">★ </span>{{ food.name }}
      </div>
      <div class="truncate text-xs text-muted">
        <span v-if="food.source === 'recipe'">Recipe · </span>
        <span v-else-if="food.brand">{{ food.brand }} · </span>
        P {{ Math.round(food.per100.protein) }} · C {{ Math.round(food.per100.carbs) }} · F {{ Math.round(food.per100.fat) }} per 100 g
      </div>
    </div>
    <div class="tabular shrink-0 text-right text-sm">
      <span class="font-bold">{{ fmtKcal(food.per100.kcal) }}</span><span class="text-xs text-muted"> kcal</span>
    </div>
  </div>
</template>
