<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Exercise, SessionEntry } from '../types';
import { entryResult } from '../domain/progression';
import { warmupSets } from '../domain/warmup';
import SetBubble from './SetBubble.vue';
import WeightStepper from './WeightStepper.vue';
import PlateView from './PlateView.vue';

const props = defineProps<{
  entry: SessionEntry;
  exercise?: Exercise;
  plates: number[];
  showWarmup?: boolean;
}>();
const emit = defineEmits<{ tap: [setIndex: number]; weight: [number] }>();

const bar = computed(() => props.exercise?.barWeight ?? 20);
const warmups = computed(() => warmupSets(props.entry.weight, bar.value));
const warmOpen = ref(false);
const warmDone = ref<Set<number>>(new Set());
function toggleWarm(i: number) {
  const s = new Set(warmDone.value);
  if (s.has(i)) s.delete(i);
  else s.add(i);
  warmDone.value = s;
}

const result = computed(() => entryResult(props.entry));
const done = computed(() => props.entry.reps.every((r) => r !== null));
</script>

<template>
  <section class="card p-4" :class="done ? (result === 'success' ? 'border-ok/50' : 'border-bad/50') : ''">
    <header class="mb-3 flex items-baseline justify-between gap-2">
      <h2 class="text-lg font-bold">{{ exercise?.name ?? entry.exerciseId }}</h2>
      <span class="tabular text-sm text-muted">{{ entry.targetSets }}×{{ entry.targetReps }}</span>
    </header>

    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <WeightStepper :model-value="entry.weight" :min="0" @update:model-value="emit('weight', $event)" />
    </div>
    <PlateView :weight="entry.weight" :bar="bar" :plates="plates" class="mb-3" />

    <div v-if="showWarmup && warmups.length" class="mb-3">
      <button type="button" class="text-sm font-semibold text-muted" @click="warmOpen = !warmOpen">
        {{ warmOpen ? '▾' : '▸' }} Warm-up ({{ warmDone.size }}/{{ warmups.length }})
      </button>
      <div v-if="warmOpen" class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="(w, i) in warmups"
          :key="i"
          type="button"
          class="chip tabular"
          :aria-pressed="warmDone.has(i)"
          @click="toggleWarm(i)"
        >
          {{ w.reps }} × {{ w.weight }}
        </button>
      </div>
    </div>

    <div class="flex flex-wrap gap-2.5">
      <SetBubble v-for="(r, i) in entry.reps" :key="i" :reps="r" :target="entry.targetReps" @tap="emit('tap', i)" />
    </div>
  </section>
</template>
