<script setup lang="ts">
import { computed } from 'vue';
import type { Readiness } from '../domain/fatigue';

const props = defineProps<{ r: Readiness }>();
const meta = computed(
  () =>
    ({
      good: { label: 'Ready', cls: 'text-ok', ring: '#2fbf71' },
      caution: { label: 'Caution', cls: 'text-warn', ring: '#f5a524' },
      fatigued: { label: 'Fatigued', cls: 'text-bad', ring: '#ef5350' },
    })[props.r.level],
);
const dash = computed(() => `${(props.r.score / 100) * 113} 113`);
</script>

<template>
  <div class="flex items-center gap-3">
    <svg viewBox="0 0 40 40" class="h-12 w-12 -rotate-90" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="none" stroke="var(--color-surface-2)" stroke-width="4" />
      <circle cx="20" cy="20" r="18" fill="none" :stroke="meta.ring" stroke-width="4" stroke-linecap="round" :stroke-dasharray="dash" />
    </svg>
    <div>
      <div class="label">Readiness</div>
      <div class="font-bold" :class="meta.cls">
        {{ meta.label }} <span class="tabular text-sm font-semibold text-muted">{{ r.score }}/100</span>
      </div>
    </div>
  </div>
</template>
