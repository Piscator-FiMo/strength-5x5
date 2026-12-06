<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { isLoaded } from './db/store';

const route = useRoute();
const fullscreen = computed(() => route.meta.fullscreen === true);

const tabs = [
  { to: '/', label: 'Today', icon: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10' },
  { to: '/workouts', label: 'Workouts', icon: 'M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8' },
  { to: '/food', label: 'Food', icon: 'M7 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M9 3v18M17 21V3c-2 1-3 3.5-3 7 0 2 1 3 3 3' },
  { to: '/history', label: 'History', icon: 'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4' },
  { to: '/analytics', label: 'Progress', icon: 'M3 20h18M6 16l4-5 3 3 5-7' },
  { to: '/settings', label: 'Settings', icon: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6' },
];

function isActive(to: string) {
  return to === '/' ? route.path === '/' : route.path.startsWith(to) || (to === '/history' && route.path.startsWith('/session'));
}
</script>

<template>
  <div v-if="!isLoaded" class="grid min-h-dvh place-items-center text-muted">Loading…</div>
  <template v-else>
    <main :class="fullscreen ? '' : 'pb-24'">
      <RouterView />
    </main>
    <nav
      v-if="!fullscreen"
      class="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 backdrop-blur-md"
    >
      <div class="mx-auto flex max-w-xl">
        <RouterLink
          v-for="t in tabs"
          :key="t.to"
          :to="t.to"
          class="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold"
          :class="isActive(t.to) ? 'text-accent' : 'text-muted'"
        >
          <svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path :d="t.icon" />
          </svg>
          {{ t.label }}
        </RouterLink>
      </div>
    </nav>
  </template>
</template>
