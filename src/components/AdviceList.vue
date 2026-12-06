<script setup lang="ts">
import type { Advice } from '../domain/recommendations';

defineProps<{ items: Advice[] }>();

const tone = {
  info: 'border-l-sky-400',
  warn: 'border-l-warn',
  alert: 'border-l-bad',
};
</script>

<template>
  <ul v-if="items.length" class="space-y-2">
    <li v-for="(a, i) in items" :key="i" class="card border-l-4 px-4 py-3" :class="tone[a.level]">
      <div class="font-semibold">{{ a.title }}</div>
      <p class="text-sm text-muted">{{ a.text }}</p>
    </li>
  </ul>
</template>
