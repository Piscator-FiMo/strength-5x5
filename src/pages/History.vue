<script setup lang="ts">
import { computed } from 'vue';
import { doneSessions, exerciseName } from '../db/store';
import { entryResult } from '../domain/progression';
import { sessionTonnage } from '../domain/metrics';
import PageHeader from '../components/PageHeader.vue';

const groups = computed(() => {
  const out: { month: string; items: typeof doneSessions.value }[] = [];
  for (const s of [...doneSessions.value].reverse()) {
    const month = new Date(s.date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const g = out[out.length - 1];
    if (g?.month === month) g.items.push(s);
    else out.push({ month, items: [s] });
  }
  return out;
});

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
const duration = (a: number, b?: number) => (b ? `${Math.round((b - a) / 60000)} min` : '');
const resultCls = { success: 'text-ok', fail: 'text-bad', skipped: 'text-muted line-through' };
</script>

<template>
  <PageHeader title="History" :subtitle="`${doneSessions.length} workouts`" />
  <div class="mx-auto max-w-xl space-y-5 px-4">
    <p v-if="!doneSessions.length" class="card p-4 text-muted">No workouts yet. Finished sessions show up here.</p>
    <section v-for="g in groups" :key="g.month">
      <h2 class="label mb-2">{{ g.month }}</h2>
      <div class="space-y-2">
        <RouterLink v-for="s in g.items" :key="s.id" :to="`/session/${s.id}`" class="card block p-4">
          <div class="flex items-baseline justify-between gap-2">
            <div class="font-bold">
              {{ fmtDay(s.date) }} · {{ s.templateName }}<span v-if="s.deload" class="text-sky-400"> · deload</span>
            </div>
            <div class="tabular text-xs text-muted">
              {{ (sessionTonnage(s) / 1000).toFixed(1) }} t<span v-if="s.finishedAt"> · {{ duration(s.startedAt, s.finishedAt) }}</span>
            </div>
          </div>
          <div class="tabular mt-1 flex flex-wrap gap-x-4 text-sm">
            <span v-for="(e, i) in s.entries" :key="i" :class="resultCls[entryResult(e)]">
              {{ exerciseName(e.exerciseId) }} {{ e.weight }}
              <span class="opacity-70">{{ e.reps.map((r) => r ?? '–').join('/') }}</span>
            </span>
          </div>
        </RouterLink>
      </div>
    </section>
  </div>
</template>
