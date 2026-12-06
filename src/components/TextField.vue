<script setup lang="ts">
import { ref, watch } from 'vue';

/** Text input that commits on change and keeps its own text while focused (see NumField). Empty reverts. */
const props = defineProps<{ modelValue: string; placeholder?: string }>();
const emit = defineEmits<{ commit: [value: string] }>();

const el = ref<HTMLInputElement>();
const text = ref(props.modelValue);
let typed = false;
const onFocus = () => (typed = false);
const onInput = () => (typed = true);
const onBlur = () => {
  if (!typed) text.value = props.modelValue;
};
watch(
  () => props.modelValue,
  (v) => {
    if (document.activeElement !== el.value) text.value = v;
  },
);

function commit() {
  const v = text.value.trim();
  if (v) emit('commit', v);
  else text.value = props.modelValue;
}
</script>

<template>
  <input
    ref="el"
    v-model="text"
    class="field"
    :placeholder="placeholder"
    @focus="onFocus"
    @input="onInput"
    @change="commit"
    @blur="onBlur"
    @keydown.enter="($event.target as HTMLInputElement).blur()"
  />
</template>
