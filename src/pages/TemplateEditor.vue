<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { WorkoutTemplate } from '../types';
import { exercises, program, templates } from '../db/store';
import { deleteTemplate, saveTemplate } from '../db/repo';
import PageHeader from '../components/PageHeader.vue';

const props = defineProps<{ id: string }>();
const router = useRouter();

const source = computed(() => templates.value.find((t) => t.id === props.id));
const draft = ref<WorkoutTemplate | null>(null);
watch(
  source,
  (t) => {
    if (t && !draft.value) draft.value = JSON.parse(JSON.stringify(t));
  },
  { immediate: true },
);

const PRESETS: [number, number][] = [
  [5, 5],
  [3, 5],
  [1, 5],
  [3, 3],
];

function addExercise() {
  const used = new Set(draft.value!.exercises.map((e) => e.exerciseId));
  const ex = exercises.value.find((e) => !used.has(e.id)) ?? exercises.value[0];
  if (!ex) return;
  draft.value!.exercises.push({ exerciseId: ex.id, sets: ex.category === 'hinge' && ex.id === 'deadlift' ? 1 : 5, reps: 5 });
}
function move(i: number, d: number) {
  const list = draft.value!.exercises;
  const j = i + d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
}

async function save() {
  if (!draft.value) return;
  draft.value.name = draft.value.name.trim() || 'Workout';
  await saveTemplate(draft.value);
  router.push('/workouts');
}
async function remove() {
  if (!draft.value || !confirm(`Delete "${draft.value.name}"? Past sessions are kept.`)) return;
  await deleteTemplate(draft.value.id, program.value);
  router.push('/workouts');
}
</script>

<template>
  <PageHeader :title="draft?.name || 'Workout'" back="/workouts">
    <button type="button" class="btn btn-primary btn-sm" @click="save">Save</button>
  </PageHeader>
  <div v-if="draft" class="mx-auto max-w-xl space-y-4 px-4">
    <label class="block">
      <span class="label">Name</span>
      <input v-model="draft.name" class="field mt-1" />
    </label>

    <div class="space-y-2">
      <div v-for="(e, i) in draft.exercises" :key="i" class="card space-y-3 p-4">
        <div class="flex items-center gap-2">
          <select v-model="e.exerciseId" class="field flex-1 font-semibold">
            <option v-for="x in exercises" :key="x.id" :value="x.id">{{ x.name }}</option>
          </select>
          <button type="button" class="btn btn-sm" :disabled="i === 0" aria-label="Move up" @click="move(i, -1)">↑</button>
          <button type="button" class="btn btn-sm" :disabled="i === draft.exercises.length - 1" aria-label="Move down" @click="move(i, 1)">↓</button>
          <button type="button" class="btn btn-sm btn-danger" aria-label="Remove" @click="draft.exercises.splice(i, 1)">✕</button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input v-model.number="e.sets" type="number" min="1" max="10" class="field tabular w-16 text-center" aria-label="Sets" />
          <span class="text-muted">×</span>
          <input v-model.number="e.reps" type="number" min="1" max="20" class="field tabular w-16 text-center" aria-label="Reps" />
          <span class="flex-1" />
          <button
            v-for="[s, r] in PRESETS"
            :key="`${s}x${r}`"
            type="button"
            class="chip tabular"
            :aria-pressed="e.sets === s && e.reps === r"
            @click="(e.sets = s), (e.reps = r)"
          >
            {{ s }}×{{ r }}
          </button>
        </div>
      </div>
    </div>

    <button type="button" class="btn w-full" @click="addExercise">+ Add exercise</button>
    <p class="text-xs text-muted">
      Classic 5x5: 2–3 compound lifts per workout. Deadlifts are usually 1×5 because they are very taxing. Manage the exercise list (increments, rest times) in Settings.
    </p>
    <button type="button" class="btn btn-danger w-full" @click="remove">Delete workout</button>
  </div>
  <p v-else class="px-4 text-muted">Workout not found.</p>
</template>
