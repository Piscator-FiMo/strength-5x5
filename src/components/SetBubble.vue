<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ reps: number | null; target: number }>();
defineEmits<{ tap: [] }>();

const state = computed(() => (props.reps === null ? 'empty' : props.reps >= props.target ? 'ok' : 'bad'));
</script>

<template>
  <button
    type="button"
    class="tabular grid h-14 w-14 shrink-0 place-items-center rounded-full text-xl font-bold transition-colors active:scale-95"
    :class="{
      'border-2 border-dashed border-line text-muted/60': state === 'empty',
      'bg-ok text-white': state === 'ok',
      'bg-bad text-white': state === 'bad',
    }"
    :aria-label="reps === null ? `Log set (${target} reps)` : `${reps} reps, tap to reduce`"
    @click="$emit('tap')"
  >
    {{ reps ?? target }}
  </button>
</template>
