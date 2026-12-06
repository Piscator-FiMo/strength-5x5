<script setup lang="ts">
import { computed, ref } from 'vue';
import { exerciseName, exercises, sessions, settings } from '../../db/store';
import { liftBests, milestones, personalRecords, type Milestone } from '../../domain/stats';
import { colorOf, fmtDate, usedLifts } from './shared';

const bests = computed(() => usedLifts.value.map((e) => ({ ex: e, ...liftBests(sessions.value, e.id) })));
const all = computed(() => milestones({ sessions: sessions.value, exercises: exercises.value, settings: settings.value }));
const earned = computed(() => all.value.filter((m) => m.earnedAt).sort((a, b) => b.earnedAt!.localeCompare(a.earnedAt!)));
const locked = computed(() => all.value.filter((m) => !m.earnedAt).sort((a, b) => b.progress - a.progress));

const prs = computed(() => personalRecords(sessions.value).reverse());
const showAll = ref(false);
const shownPrs = computed(() => (showAll.value ? prs.value : prs.value.slice(0, 15)));

const ICON: Record<Milestone['kind'], string> = {
  plates: 'M3 12h18M6 7v10M18 7v10M8.5 9v6M15.5 9v6',
  bodyweight: 'M12 5a2 2 0 1 0 0-.01M8 21l1-7-3-3 3-3h6l3 3-3 3 1 7',
  sessions: 'M5 12l4 4L19 6',
};
</script>

<template>
  <div class="space-y-4">
    <section class="card p-4">
      <h2 class="mb-2 font-bold">Personal bests</h2>
      <div class="tabular grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-2 text-sm">
        <span class="label">Lift</span>
        <span class="label text-right">Best 5×5</span>
        <span class="label text-right">Est. 1RM</span>
        <template v-for="b in bests" :key="b.exerciseId">
          <span class="flex min-w-0 items-center gap-2 font-semibold">
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: colorOf(b.exerciseId) }" />
            <span class="truncate">{{ b.ex.name }}</span>
          </span>
          <span class="text-right">
            <b>{{ b.bestWeight || '–' }}</b><span v-if="b.bestWeight" class="text-muted"> kg</span>
            <span v-if="b.bestWeightDate" class="block text-[11px] text-muted">{{ fmtDate(b.bestWeightDate) }}</span>
          </span>
          <span class="text-right">
            <b>{{ Math.round(b.bestE1rm) }}</b><span class="text-muted"> kg</span>
            <span v-if="b.bestE1rmDate" class="block text-[11px] text-muted">{{ fmtDate(b.bestE1rmDate) }}</span>
          </span>
        </template>
      </div>
    </section>

    <section>
      <h2 class="label mb-2">Milestones · {{ earned.length }} earned</h2>
      <div class="grid grid-cols-2 gap-2">
        <div v-for="m in earned" :key="m.id" class="card flex gap-3 border-accent/40 p-3">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="ICON[m.kind]" /></svg>
          </span>
          <div class="min-w-0">
            <div class="text-sm font-bold leading-tight">{{ m.title }}</div>
            <div class="text-[11px] text-muted">{{ fmtDate(m.earnedAt!) }}</div>
          </div>
        </div>
        <div v-for="m in locked" :key="m.id" class="card flex gap-3 p-3 opacity-80">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
            <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="ICON[m.kind]" /></svg>
          </span>
          <div class="min-w-0 flex-1">
            <div class="text-sm font-bold leading-tight text-muted">{{ m.title }}</div>
            <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div class="h-full rounded-full bg-muted" :style="{ width: `${m.progress * 100}%` }" />
            </div>
            <div class="tabular mt-0.5 text-[11px] text-muted">{{ Math.round(m.progress * 100) }}%</div>
          </div>
        </div>
      </div>
      <p v-if="!settings.bodyweight && !sessions.some((s) => s.bodyweight)" class="mt-2 px-1 text-xs text-muted">
        Log your bodyweight when finishing a workout (or in the Body tab) to unlock bodyweight milestones.
      </p>
    </section>

    <section class="card p-4">
      <h2 class="mb-2 font-bold">Record timeline · {{ prs.length }}</h2>
      <ol v-if="prs.length" class="relative space-y-3 border-l border-line pl-4">
        <li v-for="p in shownPrs" :key="p.sessionId + p.exerciseId + p.kind" class="relative">
          <span class="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full" :style="{ background: colorOf(p.exerciseId) }" />
          <div class="text-sm font-semibold">
            {{ exerciseName(p.exerciseId) }}:
            {{ p.kind === 'weight' ? `${p.value} kg × all sets` : `est. 1RM ${p.value} kg` }}
          </div>
          <div class="tabular text-xs text-muted">{{ fmtDate(p.date) }} · +{{ +(p.value - p.previous).toFixed(1) }} kg</div>
        </li>
      </ol>
      <p v-else class="text-sm text-muted">Beat a previous best to set your first record.</p>
      <button v-if="prs.length > 15" type="button" class="btn btn-sm mt-3 w-full" @click="showAll = !showAll">
        {{ showAll ? 'Show fewer' : `Show all ${prs.length}` }}
      </button>
    </section>
  </div>
</template>
