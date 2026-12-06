<script setup lang="ts">
import { ref, watch } from 'vue';

/**
 * Number input that commits on change. It keeps its own text while focused, so a re-render caused by
 * saving another field doesn't wipe what is being typed (a plain `:value` binding would).
 * Invalid input reverts to the stored value; clearing an optional field commits `undefined`.
 */
const props = defineProps<{
  modelValue?: number;
  min: number;
  max: number;
  required?: boolean;
  placeholder?: string;
  inputmode?: 'numeric' | 'decimal';
}>();
const emit = defineEmits<{ commit: [value: number | undefined] }>();

const show = (v: number | undefined) => (v === undefined ? '' : String(v));
const el = ref<HTMLInputElement>();
const text = ref(show(props.modelValue));
/** typed since focus; if not, leaving the field re-syncs it to the stored value */
let typed = false;
const onFocus = () => (typed = false);
const onInput = () => (typed = true);
const onBlur = () => {
  if (!typed) text.value = show(props.modelValue);
};
watch(
  () => props.modelValue,
  (v) => {
    if (document.activeElement !== el.value) text.value = show(v);
  },
);

function commit() {
  const raw = text.value.trim();
  if (!raw && !props.required) {
    emit('commit', undefined);
    return;
  }
  const v = parseFloat(raw.replace(',', '.'));
  if (Number.isFinite(v) && v >= props.min && v <= props.max) emit('commit', v);
  else text.value = show(props.modelValue);
}
</script>

<template>
  <input
    ref="el"
    v-model="text"
    class="field tabular"
    :inputmode="inputmode ?? 'decimal'"
    :placeholder="placeholder"
    @focus="onFocus"
    @input="onInput"
    @change="commit"
    @blur="onBlur"
    @keydown.enter="($event.target as HTMLInputElement).blur()"
  />
</template>
