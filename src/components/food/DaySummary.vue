<script setup lang="ts">
import { computed } from 'vue';
import type { Nutrients } from '../../types';
import type { DailyTarget } from '../../domain/nutrition';
import { fmtKcal } from './format';

const props = defineProps<{ eaten: Nutrients; target: DailyTarget | null; compact?: boolean }>();

const remaining = computed(() => (props.target ? props.target.kcal - props.eaten.kcal : null));
const pct = (v: number, t: number) => (t > 0 ? Math.min(100, (v / t) * 100) : 0);
const macros = computed(() => [
  { key: 'protein', label: 'Protein', v: props.eaten.protein, t: props.target?.protein, color: 'bg-sky-400' },
  { key: 'carbs', label: 'Carbs', v: props.eaten.carbs, t: props.target?.carbs, color: 'bg-violet-400' },
  { key: 'fat', label: 'Fat', v: props.eaten.fat, t: props.target?.fat, color: 'bg-teal-400' },
]);
</script>

<template>
  <div>
    <div class="flex items-end justify-between gap-3">
      <div>
        <div class="label">{{ remaining === null ? 'Eaten' : remaining >= 0 ? 'Remaining' : 'Over target' }}</div>
        <div class="tabular font-bold" :class="[compact ? 'text-2xl' : 'text-4xl', remaining !== null && remaining < 0 ? 'text-bad' : '']">
          {{ fmtKcal(remaining === null ? eaten.kcal : Math.abs(remaining)) }}<span class="text-sm font-semibold text-muted"> kcal</span>
        </div>
      </div>
      <div v-if="target" class="tabular text-right text-sm text-muted">
        <div>{{ fmtKcal(eaten.kcal) }} eaten</div>
        <div>{{ fmtKcal(target.kcal) }} target</div>
      </div>
    </div>
    <div v-if="target" class="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" :aria-valuenow="Math.round(eaten.kcal)" :aria-valuemax="target.kcal">
      <div class="h-full rounded-full" :class="eaten.kcal > target.kcal ? 'bg-bad' : 'bg-accent'" :style="{ width: `${pct(eaten.kcal, target.kcal)}%` }" />
    </div>
    <div class="mt-3 grid grid-cols-3 gap-3">
      <div v-for="m in macros" :key="m.key">
        <div class="flex items-baseline justify-between text-xs">
          <span class="text-muted">{{ m.label }}</span>
          <span class="tabular"><b>{{ Math.round(m.v) }}</b><span v-if="m.t" class="text-muted">/{{ m.t }}</span> g</span>
        </div>
        <div v-if="m.t" class="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div class="h-full rounded-full" :class="m.color" :style="{ width: `${pct(m.v, m.t)}%` }" />
        </div>
      </div>
    </div>
  </div>
</template>
