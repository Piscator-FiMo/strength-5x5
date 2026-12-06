<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { exerciseById, exerciseName, exercises, sessions, settings } from '../db/store';
import { achievementsForSession } from '../domain/stats';
import { deleteSession, tapSet, updateEntry, updateSession } from '../db/repo';
import { computeAllLiftStates } from '../domain/progression';
import { sessionTonnage } from '../domain/metrics';
import ExerciseCard from '../components/ExerciseCard.vue';
import PageHeader from '../components/PageHeader.vue';

const props = defineProps<{ id: string }>();
const router = useRouter();

const session = computed(() => sessions.value.find((s) => s.id === props.id));
const states = computed(() => computeAllLiftStates(exercises.value, sessions.value));
const title = computed(() =>
  session.value ? new Date(session.value.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }) : 'Workout',
);
const isLatest = computed(() => {
  const done = sessions.value.filter((s) => s.status === 'done');
  return done[done.length - 1]?.id === props.id;
});

const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

const achievements = computed(() =>
  achievementsForSession(props.id, { sessions: sessions.value, exercises: exercises.value, settings: settings.value }),
);
const hasAchievements = computed(
  () => achievements.value.prs.length > 0 || achievements.value.milestones.length > 0 || achievements.value.streak !== undefined,
);

async function remove() {
  if (!session.value || !confirm('Delete this workout permanently?')) return;
  await deleteSession(session.value.id);
  router.replace('/history');
}
</script>

<template>
  <PageHeader :title="title" :subtitle="session ? `${session.templateName}${session.deload ? ' · deload' : ''}` : ''" back="/history" />
  <div v-if="session" class="mx-auto max-w-xl space-y-3 px-4">
    <div class="card grid grid-cols-3 divide-x divide-line p-3 text-center">
      <div>
        <div class="label">Volume</div>
        <div class="tabular font-bold">{{ (sessionTonnage(session) / 1000).toFixed(2) }} t</div>
      </div>
      <div>
        <div class="label">Duration</div>
        <div class="tabular font-bold">{{ session.finishedAt ? Math.round((session.finishedAt - session.startedAt) / 60000) + ' min' : '–' }}</div>
      </div>
      <div>
        <div class="label">RPE</div>
        <div class="tabular font-bold">{{ session.rpe ?? '–' }}</div>
      </div>
    </div>

    <section v-if="hasAchievements" class="card border-accent/50 p-4">
      <div class="mb-2 flex items-center gap-2">
        <span class="grid h-8 w-8 place-items-center rounded-full bg-accent text-accent-ink" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="currentColor"><path d="M7 4h10v3a5 5 0 0 1-10 0V4zm-3 1h3v2a3 3 0 0 1-3-2zm13 0h3a3 3 0 0 1-3 2V5zM10 14h4v3h3v3H7v-3h3v-3z" /></svg>
        </span>
        <h2 class="font-bold">Achievements</h2>
      </div>
      <ul class="space-y-1 text-sm">
        <li v-for="p in achievements.prs" :key="p.exerciseId + p.kind">
          <b>New PR:</b> {{ exerciseName(p.exerciseId) }}
          {{ p.kind === 'weight' ? `${p.value} kg for all sets` : `est. 1RM ${p.value} kg` }}
          <span class="text-muted">(+{{ +(p.value - p.previous).toFixed(1) }} kg)</span>
        </li>
        <li v-for="m in achievements.milestones" :key="m.id"><b>Milestone:</b> {{ m.title }}</li>
        <li v-if="achievements.streak !== undefined">
          <b>Week complete!</b> {{ achievements.streak }}-week streak<span v-if="achievements.streak >= 4">. Keep it going</span>
        </li>
      </ul>
    </section>

    <section v-if="isLatest" class="card p-4">
      <div class="label mb-2">Next time</div>
      <ul class="space-y-1 text-sm">
        <li v-for="e in session.entries" :key="e.exerciseId" class="flex justify-between gap-3">
          <span>{{ exerciseById.get(e.exerciseId)?.name }}</span>
          <span class="tabular text-right">
            <b>{{ states[e.exerciseId]?.workingWeight }} kg</b>
            <span class="block text-xs text-muted">{{ states[e.exerciseId]?.reason }}</span>
          </span>
        </li>
      </ul>
    </section>

    <ExerciseCard
      v-for="(e, ei) in session.entries"
      :key="e.exerciseId + ei"
      :entry="e"
      :exercise="exerciseById.get(e.exerciseId)"
      :plates="settings.plates"
      @tap="(si) => tapSet(session!, ei, si, exerciseById.get(e.exerciseId), false)"
      @weight="(w) => updateEntry(session!, ei, { weight: w })"
    />

    <div class="card space-y-3 p-4">
      <div>
        <div class="label mb-2">RPE</div>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="r in RPES"
            :key="r"
            type="button"
            class="chip tabular"
            :aria-pressed="session.rpe === r"
            @click="updateSession(session.id, { rpe: r })"
          >
            {{ r }}
          </button>
        </div>
      </div>
      <label class="flex items-center gap-2">
        <span class="label flex-1">Bodyweight</span>
        <input
          class="field tabular w-24 text-center"
          inputmode="decimal"
          :value="session.bodyweight ?? ''"
          placeholder="kg"
          @change="
            (ev) => {
              const v = parseFloat((ev.target as HTMLInputElement).value.replace(',', '.'));
              updateSession(session!.id, { bodyweight: Number.isFinite(v) ? v : undefined });
            }
          "
        />
      </label>
      <label class="block">
        <span class="label">Notes</span>
        <textarea
          class="field mt-1"
          rows="2"
          :value="session.notes ?? ''"
          @change="updateSession(session!.id, { notes: ($event.target as HTMLTextAreaElement).value })"
        />
      </label>
      <label class="flex items-center justify-between">
        <span>Counted as deload session</span>
        <input
          type="checkbox"
          class="h-5 w-5 accent-sky-400"
          :checked="session.deload"
          @change="updateSession(session!.id, { deload: ($event.target as HTMLInputElement).checked })"
        />
      </label>
    </div>
    <p class="px-1 text-xs text-muted">Edits here recalculate progression and recommendations instantly.</p>
    <button type="button" class="btn btn-danger w-full" @click="remove">Delete workout</button>
  </div>
  <p v-else class="px-4 text-muted">Workout not found.</p>
</template>
