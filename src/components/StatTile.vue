<script setup lang="ts">
defineProps<{ label: string; value: string | number; unit?: string; sub?: string; tone?: 'ok' | 'warn' | 'accent' }>();
</script>

<template>
  <div class="card min-w-0 p-3">
    <div class="label truncate">{{ label }}</div>
    <div
      class="tabular truncate text-xl font-bold"
      :class="{ 'text-ok': tone === 'ok', 'text-warn': tone === 'warn', 'text-accent': tone === 'accent' }"
    >
      {{ value }}<span v-if="unit" class="text-xs font-semibold text-muted"> {{ unit }}</span>
    </div>
    <div v-if="sub" class="truncate text-xs text-muted">{{ sub }}</div>
  </div>
</template>
