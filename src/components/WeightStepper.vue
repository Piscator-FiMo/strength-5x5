<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(defineProps<{ modelValue: number; step?: number; min?: number }>(), { step: 2.5, min: 0 });
const emit = defineEmits<{ 'update:modelValue': [number] }>();

const text = ref(String(props.modelValue));
watch(
  () => props.modelValue,
  (v) => (text.value = String(v)),
);

function set(v: number) {
  const clean = Math.max(props.min, Math.round(v * 100) / 100);
  text.value = String(clean);
  if (clean !== props.modelValue) emit('update:modelValue', clean);
}

function commit() {
  const v = parseFloat(text.value.replace(',', '.'));
  if (Number.isFinite(v)) set(v);
  else text.value = String(props.modelValue);
}
</script>

<template>
  <div class="flex items-center gap-2">
    <button type="button" class="btn h-11 w-11 p-0 text-xl" aria-label="Decrease weight" @click="set(modelValue - step)">−</button>
    <label class="relative">
      <input
        v-model="text"
        class="field tabular w-24 text-center text-xl font-bold"
        inputmode="decimal"
        aria-label="Weight in kg"
        @blur="commit"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
      <span class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted">kg</span>
    </label>
    <button type="button" class="btn h-11 w-11 p-0 text-xl" aria-label="Increase weight" @click="set(modelValue + step)">+</button>
  </div>
</template>
