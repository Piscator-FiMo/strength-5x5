<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { doneSessions } from '../db/store';
import PageHeader from '../components/PageHeader.vue';
import OverviewTab from './progress/OverviewTab.vue';
import LiftsTab from './progress/LiftsTab.vue';
import RecordsTab from './progress/RecordsTab.vue';
import BodyTab from './progress/BodyTab.vue';
import FatigueTab from './progress/FatigueTab.vue';
import NutritionTab from './progress/NutritionTab.vue';

const TABS = [
  { id: 'overview', label: 'Overview', comp: OverviewTab },
  { id: 'lifts', label: 'Lifts', comp: LiftsTab },
  { id: 'records', label: 'Records', comp: RecordsTab },
  { id: 'body', label: 'Body', comp: BodyTab },
  { id: 'nutrition', label: 'Nutrition', comp: NutritionTab },
  { id: 'fatigue', label: 'Fatigue', comp: FatigueTab },
] as const;

const route = useRoute();
const router = useRouter();
const active = computed(() => TABS.find((t) => t.id === route.query.tab) ?? TABS[0]);
function select(id: string) {
  router.replace({ query: { ...route.query, tab: id } });
}
</script>

<template>
  <PageHeader title="Progress" :subtitle="`${doneSessions.length} workouts logged`" />
  <div class="mx-auto max-w-xl px-4">
    <p v-if="!doneSessions.length && active.id !== 'nutrition'" class="card p-4 text-muted">
      Log a few workouts to see your progress here. To explore the app first, load demo data in Settings.
      <button type="button" class="mt-2 block font-semibold text-accent" @click="select('nutrition')">Nutrition & weight →</button>
    </p>
    <template v-else>
      <nav class="top-safe sticky z-20 -mx-4 mb-4 flex gap-2 overflow-x-auto bg-bg/90 px-4 py-2 backdrop-blur-md">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          class="chip shrink-0"
          :aria-pressed="t.id === active.id"
          @click="select(t.id)"
        >
          {{ t.label }}
        </button>
      </nav>
      <component :is="active.comp" @navigate="select" />
    </template>
  </div>
</template>
