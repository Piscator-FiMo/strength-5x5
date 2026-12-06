<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import { activeSession, exerciseById, settings } from '../db/store';
import { deleteSession, finishSession, tapSet, updateEntry } from '../db/repo';
import { useWakeLock } from '../composables/useWakeLock';
import { useNow } from '../composables/useNow';
import ExerciseCard from '../components/ExerciseCard.vue';
import RestTimer from '../components/RestTimer.vue';

const router = useRouter();
useWakeLock();
const now = useNow(1000);

const session = activeSession;

const elapsed = computed(() => {
  if (!session.value) return '';
  const m = Math.floor((now.value - session.value.startedAt) / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
});

const openSets = computed(() => session.value?.entries.reduce((n, e) => n + e.reps.filter((r) => r === null).length, 0) ?? 0);

// finish dialog
const showFinish = ref(false);
const finishing = ref(false);
const rpe = ref<number | undefined>(undefined);
const bodyweight = ref('');
const notes = ref('');
const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

watchEffect(() => {
  if (!session.value && !finishing.value) router.replace('/');
});

async function finish() {
  if (!session.value) return;
  finishing.value = true;
  const id = session.value.id;
  const bw = parseFloat(bodyweight.value.replace(',', '.'));
  await finishSession(session.value, {
    rpe: rpe.value,
    bodyweight: Number.isFinite(bw) ? bw : undefined,
    notes: notes.value.trim() || undefined,
  });
  router.replace(`/session/${id}`);
}

async function discard() {
  if (!session.value) return;
  if (!confirm('Discard this workout? Nothing will be saved.')) return;
  await deleteSession(session.value.id);
}
</script>

<template>
  <div v-if="session" :class="session.restEndsAt ? 'pb-40' : 'pb-10'">
    <header class="pt-safe sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md">
      <div class="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 pb-3">
        <button type="button" class="text-sm font-semibold text-muted" @click="router.push('/')">‹ Home</button>
        <div class="text-center">
          <div class="font-bold">
            {{ session.templateName }}<span v-if="session.deload" class="text-sky-400"> · deload</span>
          </div>
          <div class="tabular text-xs text-muted">{{ elapsed }}</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" @click="showFinish = true">Finish</button>
      </div>
    </header>

    <div class="mx-auto max-w-xl space-y-3 px-4 pt-4">
      <ExerciseCard
        v-for="(e, ei) in session.entries"
        :key="e.exerciseId + ei"
        :entry="e"
        :exercise="exerciseById.get(e.exerciseId)"
        :plates="settings.plates"
        show-warmup
        @tap="(si) => tapSet(session!, ei, si, exerciseById.get(e.exerciseId), true)"
        @weight="(w) => updateEntry(session!, ei, { weight: w })"
      />
      <p class="px-1 text-center text-xs text-muted">
        Tap a set when done. Tap again to lower the rep count if you missed reps.
      </p>
      <button type="button" class="btn btn-danger w-full" @click="discard">Discard workout</button>
    </div>

    <RestTimer :session="session" />

    <div v-if="showFinish" class="fixed inset-0 z-50 flex items-end bg-black/60" @click.self="showFinish = false">
      <div class="pb-safe w-full rounded-t-3xl border-t border-line bg-surface">
        <div class="mx-auto max-w-xl space-y-4 p-5">
          <h2 class="text-xl font-bold">Finish workout</h2>
          <p v-if="openSets > 0" class="rounded-xl bg-warn/15 p-3 text-sm text-warn">
            {{ openSets }} set{{ openSets > 1 ? 's' : '' }} not logged. Unlogged sets on a started exercise count as missed.
          </p>
          <div>
            <div class="label mb-2">How hard was it? (RPE)</div>
            <div class="flex flex-wrap gap-2">
              <button v-for="r in RPES" :key="r" type="button" class="chip tabular" :aria-pressed="rpe === r" @click="rpe = r">{{ r }}</button>
            </div>
            <p class="mt-1 text-xs text-muted">6 = easy · 8 = 2 reps left · 10 = nothing left</p>
          </div>
          <label class="block">
            <span class="label">Bodyweight (optional)</span>
            <input v-model="bodyweight" class="field mt-1" inputmode="decimal" placeholder="kg" />
          </label>
          <label class="block">
            <span class="label">Notes</span>
            <textarea v-model="notes" class="field mt-1" rows="2" placeholder="Sleep, form cues, how it felt…" />
          </label>
          <div class="flex gap-2">
            <button type="button" class="btn flex-1" @click="showFinish = false">Back</button>
            <button type="button" class="btn btn-primary flex-1" @click="finish">Save workout</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
