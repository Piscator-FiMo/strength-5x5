<script setup lang="ts">
defineProps<{ title: string; subtitle?: string; back?: string }>();
</script>

<template>
  <header class="pt-safe mx-auto flex max-w-xl items-end justify-between gap-3 px-4 pb-3">
    <div class="min-w-0">
      <RouterLink v-if="back" :to="back" class="mb-1 inline-block text-sm font-semibold text-accent">‹ Back</RouterLink>
      <h1 class="truncate text-3xl font-bold tracking-tight">{{ title }}</h1>
      <p v-if="subtitle" class="text-sm text-muted">{{ subtitle }}</p>
    </div>
    <slot />
  </header>
</template>
