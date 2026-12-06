<script setup lang="ts">
import { computed } from 'vue';
import { platesPerSide } from '../domain/plates';

const props = defineProps<{ weight: number; bar: number; plates: number[] }>();

const result = computed(() => platesPerSide(props.weight, props.bar, props.plates));

// Competition plate colours
const COLORS: Record<string, string> = {
  '25': '#d23c3c',
  '20': '#2f6fd6',
  '15': '#e3b622',
  '10': '#2f9e5a',
  '5': '#e8e8e8',
  '2.5': '#3a3a3a',
  '1.25': '#b8b8b8',
};
function style(p: number) {
  const h = 14 + Math.min(p, 25) * 1.1;
  return { height: `${h}px`, background: COLORS[String(p)] ?? '#888' };
}
</script>

<template>
  <div class="flex items-center gap-2 text-xs text-muted">
    <div class="flex h-10 items-center">
      <div class="h-1.5 w-4 rounded-l bg-muted/60" />
      <div v-for="(p, i) in result.perSide" :key="i" class="mx-px w-2 rounded-sm border border-black/30" :style="style(p)" />
      <div class="h-1.5 w-3 rounded-r bg-muted/60" />
    </div>
    <span v-if="result.perSide.length" class="tabular">{{ result.perSide.join(' + ') }} / side</span>
    <span v-else>Empty bar ({{ bar }} kg)</span>
    <span v-if="result.remainder > 0" class="text-warn">({{ result.remainder }} kg can't be loaded)</span>
  </div>
</template>
