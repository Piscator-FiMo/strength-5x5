<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Session } from '../types';
import { useNow } from '../composables/useNow';
import { endBeep, tick } from '../composables/useSound';
import { cuesBetween } from '../domain/timerCues';
import { adjustRest } from '../db/repo';
import { exerciseName, settings } from '../db/store';

const props = defineProps<{ session: Session }>();

const now = useNow(250);
const remaining = computed(() => (props.session.restEndsAt ? Math.ceil((props.session.restEndsAt - now.value) / 1000) : null));
const total = computed(() =>
  props.session.restEndsAt && props.session.restStartedAt ? (props.session.restEndsAt - props.session.restStartedAt) / 1000 : 1,
);
const progress = computed(() => (remaining.value === null ? 0 : Math.min(1, Math.max(0, 1 - remaining.value / total.value))));
const over = computed(() => remaining.value !== null && remaining.value <= 0);

const mmss = computed(() => {
  const r = Math.abs(remaining.value ?? 0);
  return `${over.value && r > 0 ? '+' : ''}${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
});

/** Next set to do, for the "up next" label. */
const next = computed(() => {
  for (const e of props.session.entries) {
    const i = e.reps.findIndex((r) => r === null);
    if (i >= 0) return `${exerciseName(e.exerciseId)} · set ${i + 1} · ${e.weight} kg`;
  }
  return null;
});

const lastWasFail = computed(() => {
  const t = props.session.restStartedAt;
  for (const e of props.session.entries) {
    const i = e.completedAt.indexOf(t ?? -1);
    if (i >= 0) return (e.reps[i] ?? 0) < e.targetReps;
  }
  return false;
});

// Sounds: 3-2-1 countdown ticks and the end beep (see cuesBetween for the timing rules,
// e.g. no late beep when the end passed while the app was in the background).
const remainingMs = computed(() => (props.session.restEndsAt ? props.session.restEndsAt - now.value : null));
watch(remainingMs, (cur, prev) => {
  if (!settings.value.sound) return;
  for (const cue of cuesBetween(prev ?? null, cur, { countdown: settings.value.countdownBeeps !== false })) {
    if (cue === 'tick') tick();
    else endBeep();
  }
});

// Full-screen "GO" flash when the rest ends, also when returning to the app shortly after.
const flash = ref(false);
let flashTimer: ReturnType<typeof setTimeout> | undefined;
watch(over, (isOver) => {
  const end = props.session.restEndsAt;
  if (!isOver || !end || now.value - end > 60_000) return;
  flash.value = true;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (flash.value = false), 1400);
});
</script>

<template>
  <div
    v-if="session.restEndsAt"
    class="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md"
  >
    <div class="h-1 bg-surface-2">
      <div class="h-full transition-[width] duration-200" :class="over ? 'bg-ok' : lastWasFail ? 'bg-bad' : 'bg-accent'" :style="{ width: `${progress * 100}%` }" />
    </div>
    <div class="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
      <div class="min-w-0 flex-1">
        <div class="label">{{ over ? 'Go! Next set' : lastWasFail ? 'Rest (missed reps)' : 'Rest' }}</div>
        <div class="tabular text-4xl font-bold" :class="over ? 'pulse-go text-ok' : ''">{{ mmss }}</div>
        <div v-if="next" class="truncate text-xs text-muted">Up next: {{ next }}</div>
      </div>
      <button type="button" class="btn btn-sm" @click="adjustRest(session, -30)">−30</button>
      <button type="button" class="btn btn-sm" @click="adjustRest(session, 30)">+30</button>
      <button type="button" class="btn btn-sm" @click="adjustRest(session, 'skip')">{{ over ? 'Done' : 'Skip' }}</button>
    </div>
  </div>

  <div v-if="flash" class="go-flash pointer-events-none fixed inset-0 z-50 grid place-items-center" data-testid="go-flash" aria-hidden="true">
    <span class="text-8xl font-black tracking-tight text-white drop-shadow-lg">GO</span>
  </div>
</template>
