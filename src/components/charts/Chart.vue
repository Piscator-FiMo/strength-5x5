<script setup lang="ts">
import VChart from 'vue-echarts';

/**
 * Sized wrapper around vue-echarts. vue-echarts injects an unlayered `height:100%` rule at runtime,
 * which beats Tailwind's layered h-* utilities on the chart itself, so the height lives on this div
 * (as an inline style) and the chart fills it.
 */
withDefaults(defineProps<{ option: Record<string, unknown>; height?: string }>(), { height: '11rem' });
</script>

<template>
  <div class="w-full" :style="{ height }">
    <VChart :option="option" autoresize />
  </div>
</template>
