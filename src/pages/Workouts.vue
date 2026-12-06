<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { program, templates, exerciseName } from '../db/store';
import { saveProgram, saveTemplate, uid } from '../db/repo';
import { mesoInfo } from '../domain/mesocycle';
import { isoDate } from '../domain/util';
import type { Program } from '../types';
import PageHeader from '../components/PageHeader.vue';

const router = useRouter();
const meso = computed(() => mesoInfo(program.value));
const nameOf = (id: string) => templates.value.find((t) => t.id === id)?.name ?? '?';
const notInRotation = computed(() => templates.value.filter((t) => !program.value.rotation.includes(t.id)));

function patch(p: Partial<Program>) {
  return saveProgram({ ...program.value, ...p });
}
function move(i: number, d: number) {
  const r = [...program.value.rotation];
  const j = i + d;
  if (j < 0 || j >= r.length) return;
  [r[i], r[j]] = [r[j], r[i]];
  return patch({ rotation: r });
}
function removeFromRotation(i: number) {
  return patch({ rotation: program.value.rotation.filter((_, k) => k !== i) });
}

async function newTemplate() {
  const id = uid();
  await saveTemplate({
    id,
    name: `Workout ${String.fromCharCode(65 + templates.value.length)}`,
    order: templates.value.length,
    exercises: [],
  });
  router.push(`/workouts/${id}`);
}

function num(e: Event) {
  return parseFloat((e.target as HTMLInputElement).value);
}
function restartMeso() {
  if (confirm('Start a new mesocycle from today (week 1)?')) return patch({ mesoStart: isoDate(new Date()) });
}
</script>

<template>
  <PageHeader title="Workouts">
    <button type="button" class="btn btn-primary btn-sm" @click="newTemplate">+ New</button>
  </PageHeader>
  <div class="mx-auto max-w-xl space-y-6 px-4">
    <section class="space-y-2">
      <RouterLink v-for="t in templates" :key="t.id" :to="`/workouts/${t.id}`" class="card block p-4">
        <div class="flex items-center justify-between">
          <div class="text-lg font-bold">{{ t.name }}</div>
          <span class="text-muted">›</span>
        </div>
        <div class="mt-1 text-sm text-muted">
          <span v-for="(e, i) in t.exercises" :key="i">{{ i ? ' · ' : '' }}{{ exerciseName(e.exerciseId) }} {{ e.sets }}×{{ e.reps }}</span>
          <span v-if="!t.exercises.length">No exercises yet</span>
        </div>
      </RouterLink>
    </section>

    <section>
      <h2 class="label mb-2">Rotation</h2>
      <div class="card divide-y divide-line">
        <div v-for="(id, i) in program.rotation" :key="id + i" class="flex items-center gap-2 px-4 py-2.5">
          <span class="tabular w-6 text-muted">{{ i + 1 }}.</span>
          <span class="flex-1 font-semibold">{{ nameOf(id) }}</span>
          <button type="button" class="btn btn-sm" :disabled="i === 0" aria-label="Move up" @click="move(i, -1)">↑</button>
          <button type="button" class="btn btn-sm" :disabled="i === program.rotation.length - 1" aria-label="Move down" @click="move(i, 1)">↓</button>
          <button type="button" class="btn btn-sm btn-danger" aria-label="Remove" @click="removeFromRotation(i)">✕</button>
        </div>
        <div v-if="!program.rotation.length" class="px-4 py-3 text-sm text-muted">Empty: the first workout is suggested every time.</div>
        <div v-if="notInRotation.length" class="flex flex-wrap gap-2 px-4 py-3">
          <button v-for="t in notInRotation" :key="t.id" type="button" class="chip" @click="patch({ rotation: [...program.rotation, t.id] })">
            + {{ t.name }}
          </button>
        </div>
      </div>
      <p class="mt-1 px-1 text-xs text-muted">Workouts alternate in this order (A, B, A, B…), 3 sessions per week.</p>
    </section>

    <section>
      <h2 class="label mb-2">Mesocycle</h2>
      <div class="card space-y-4 p-4">
        <div class="flex items-center justify-between">
          <div>
            <div class="font-semibold">Cycle {{ meso.cycle }}, week {{ meso.week }} of {{ meso.totalWeeks }}</div>
            <div class="text-xs text-muted">Started {{ meso.cycleStart.toLocaleDateString() }}</div>
          </div>
          <button type="button" class="btn btn-sm" @click="restartMeso">Restart</button>
        </div>
        <label class="flex items-center justify-between gap-3">
          <span>Planned deload week</span>
          <input
            type="checkbox"
            class="h-5 w-5 accent-amber-500"
            :checked="program.deloadEnabled"
            @change="patch({ deloadEnabled: ($event.target as HTMLInputElement).checked })"
          />
        </label>
        <label class="flex items-center justify-between gap-3">
          <span>Cycle length (weeks, last = deload)</span>
          <input
            type="number"
            min="2"
            max="12"
            class="field tabular w-20 text-center"
            :value="program.mesoWeeks"
            @change="(e) => num(e) >= 1 && patch({ mesoWeeks: Math.round(num(e)) })"
          />
        </label>
        <label class="flex items-center justify-between gap-3">
          <span>Deload weight reduction (%)</span>
          <input
            type="number"
            min="5"
            max="40"
            step="5"
            class="field tabular w-20 text-center"
            :value="Math.round(program.mesoDeloadPct * 100)"
            @change="(e) => num(e) > 0 && patch({ mesoDeloadPct: num(e) / 100 })"
          />
        </label>
        <p class="text-xs text-muted">
          During the deload week, weights drop by this amount and sets go from 5 to 3. Working weights are kept and progression continues afterwards.
        </p>
      </div>
    </section>
  </div>
</template>
