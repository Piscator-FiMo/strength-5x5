<script setup lang="ts">
import { ref } from 'vue';
import type { Category, Exercise } from '../types';
import { exercises, nutritionProfile, program, settings, templates, doneSessions } from '../db/store';
import { nutritionPlan } from '../composables/nutritionPlan';
import {
  deleteExercise,
  exportData,
  importData,
  loadDemoData,
  resetAll,
  saveExercise,
  updateExercise,
  updateNutritionProfile,
  updateSettings,
  uid,
} from '../db/repo';
import type { NutritionProfile } from '../types';
import { testSounds } from '../composables/useSound';
import PageHeader from '../components/PageHeader.vue';
import NumField from '../components/NumField.vue';
import TextField from '../components/TextField.vue';

const open = ref<string | null>(null);
const CATEGORIES: Category[] = ['squat', 'press', 'pull', 'hinge', 'other'];
const ALL_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];
const message = ref('');

function flash(m: string) {
  message.value = m;
  setTimeout(() => (message.value = ''), 3000);
}

function update(e: Exercise, patch: Partial<Exercise>) {
  return updateExercise(e.id, patch);
}
async function addExercise() {
  const id = uid();
  await saveExercise({
    id,
    name: 'New exercise',
    category: 'other',
    increment: 2.5,
    deloadPct: 0.1,
    barWeight: 20,
    startWeight: 20,
    restSecSuccess: 90,
    restSecFail: 300,
  });
  open.value = id;
}
async function removeExercise(e: Exercise) {
  if (templates.value.some((t) => t.exercises.some((x) => x.exerciseId === e.id))) {
    alert(`${e.name} is used in a workout. Remove it there first.`);
    return;
  }
  if (confirm(`Delete ${e.name}? Logged sets stay in history.`)) await deleteExercise(e.id);
}

function togglePlate(p: number) {
  return updateSettings((cur) => ({
    plates: cur.plates.includes(p) ? cur.plates.filter((x) => x !== p) : [...cur.plates, p].sort((a, b) => b - a),
  }));
}

async function doExport() {
  const data = await exportData();
  const name = `strength-5x5-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Strength 5x5 backup' });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function doImport(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  if (!confirm('Replace ALL current data with this backup?')) return;
  try {
    await importData(JSON.parse(await f.text()));
    flash('Backup restored.');
  } catch (e) {
    alert(`Import failed: ${(e as Error).message}`);
  }
}

async function doDemo() {
  if (doneSessions.value.length && !confirm('Replace your workout history with ~10 weeks of demo data?')) return;
  await loadDemoData(exercises.value, templates.value, program.value);
  flash('Demo data loaded. Check Today and Progress.');
}
async function doReset() {
  if (!confirm('Delete ALL data and restore defaults? Export a backup first!')) return;
  if (!confirm('Really delete everything?')) return;
  await resetAll();
  flash('All data reset.');
}

const ACTIVITY = [
  { v: 1.2, label: 'Desk job, little exercise' },
  { v: 1.375, label: 'Light: 1–3 workouts/week' },
  { v: 1.55, label: 'Moderate: 3–5 workouts/week' },
  { v: 1.725, label: 'Very active: daily hard training or physical job' },
];
const RATES = [0, 0.25, 0.5, 0.75, 1];
function setNutrition(patch: Partial<NutritionProfile>) {
  return updateNutritionProfile(patch);
}

const persisted = ref<boolean | null>(null);
navigator.storage?.persisted?.().then((p) => (persisted.value = p)).catch(() => {});
</script>

<template>
  <PageHeader title="Settings" />
  <div class="mx-auto max-w-xl space-y-6 px-4">
    <div v-if="message" class="card border-ok/60 p-3 text-sm text-ok">{{ message }}</div>

    <section>
      <div class="mb-2 flex items-center justify-between">
        <h2 class="label">Exercises</h2>
        <button type="button" class="btn btn-sm" @click="addExercise">+ Add</button>
      </div>
      <div class="card divide-y divide-line">
        <div v-for="e in exercises" :key="e.id">
          <button type="button" class="flex w-full items-center justify-between px-4 py-3 text-left" @click="open = open === e.id ? null : e.id">
            <span class="font-semibold">{{ e.name }}</span>
            <span class="tabular text-sm text-muted">+{{ e.increment }} kg · {{ e.restSecSuccess }}/{{ e.restSecFail }} s {{ open === e.id ? '▾' : '▸' }}</span>
          </button>
          <div v-if="open === e.id" class="grid grid-cols-2 gap-3 px-4 pb-4">
            <label class="col-span-2">
              <span class="label">Name</span>
              <TextField class="mt-1" :model-value="e.name" @commit="(v) => update(e, { name: v })" />
            </label>
            <label>
              <span class="label">Type</span>
              <select class="field mt-1" :value="e.category" @change="update(e, { category: ($event.target as HTMLSelectElement).value as Category })">
                <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
              </select>
            </label>
            <label>
              <span class="label">Start weight (kg)</span>
              <NumField class="mt-1" required :min="0" :max="1000" :model-value="e.startWeight" @commit="(v) => v !== undefined && update(e, { startWeight: v })" />
            </label>
            <label>
              <span class="label">Increment (kg)</span>
              <NumField class="mt-1" required :min="0" :max="100" :model-value="e.increment" @commit="(v) => v !== undefined && update(e, { increment: v })" />
            </label>
            <label>
              <span class="label">Bar (kg)</span>
              <NumField class="mt-1" required :min="0" :max="100" :model-value="e.barWeight" @commit="(v) => v !== undefined && update(e, { barWeight: v })" />
            </label>
            <label>
              <span class="label">Rest after success (s)</span>
              <NumField class="mt-1" required inputmode="numeric" :min="1" :max="3600" :model-value="e.restSecSuccess" @commit="(v) => v !== undefined && update(e, { restSecSuccess: Math.round(v) })" />
            </label>
            <label>
              <span class="label">Rest after miss (s)</span>
              <NumField class="mt-1" required inputmode="numeric" :min="1" :max="3600" :model-value="e.restSecFail" @commit="(v) => v !== undefined && update(e, { restSecFail: Math.round(v) })" />
            </label>
            <label>
              <span class="label">Deload after 3 fails (%)</span>
              <NumField class="mt-1" required :min="1" :max="90" :model-value="Math.round(e.deloadPct * 100)" @commit="(v) => v !== undefined && update(e, { deloadPct: v / 100 })" />
            </label>
            <div class="flex items-end">
              <button type="button" class="btn btn-danger btn-sm w-full" @click="removeExercise(e)">Delete</button>
            </div>
          </div>
        </div>
      </div>
      <p class="mt-1 px-1 text-xs text-muted">The start weight is only used until you've logged the exercise. After that, weights come from your history.</p>
    </section>

    <section>
      <h2 class="label mb-2">Profile</h2>
      <div class="card space-y-3 p-4">
        <div class="flex items-center justify-between gap-3">
          <span>Sex <span class="block text-xs text-muted">For strength standards and calorie needs</span></span>
          <div class="flex gap-1">
            <button type="button" class="chip" :aria-pressed="settings.sex === 'male'" @click="updateSettings({ sex: 'male' })">Male</button>
            <button type="button" class="chip" :aria-pressed="settings.sex === 'female'" @click="updateSettings({ sex: 'female' })">Female</button>
          </div>
        </div>
        <label class="flex items-center justify-between gap-3">
          <span>Bodyweight (if not logged)</span>
          <NumField
            class="w-24 text-center"
            placeholder="kg"
            :min="20"
            :max="400"
            :model-value="settings.bodyweight"
            @commit="(v) => updateSettings({ bodyweight: v })"
          />
        </label>
        <p class="text-xs text-muted">Used for relative strength levels and bodyweight milestones. Bodyweight logged after workouts takes priority.</p>
      </div>
    </section>


    <section id="nutrition">
      <h2 class="label mb-2">Nutrition</h2>
      <div class="card space-y-3 p-4">
        <div class="grid grid-cols-2 gap-3">
          <label>
            <span class="label">Height (cm)</span>
            <NumField
              class="mt-1"
              inputmode="numeric"
              :model-value="nutritionProfile.heightCm"
              :min="100"
              :max="250"
              aria-label="Height in cm"
              @commit="(v) => setNutrition({ heightCm: v })"
            />
          </label>
          <label>
            <span class="label">Year of birth</span>
            <NumField
              class="mt-1"
              inputmode="numeric"
              :model-value="nutritionProfile.birthYear"
              :min="1900"
              :max="new Date().getFullYear() - 10"
              aria-label="Year of birth"
              @commit="(v) => setNutrition({ birthYear: v })"
            />
          </label>
        </div>
        <label class="block">
          <span class="label">Activity</span>
          <select
            class="field mt-1"
            :value="nutritionProfile.activity"
            @change="setNutrition({ activity: parseFloat(($event.target as HTMLSelectElement).value) })"
          >
            <option v-for="a in ACTIVITY" :key="a.v" :value="a.v">{{ a.label }}</option>
          </select>
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label>
            <span class="label">Goal weight (kg)</span>
            <NumField
              class="mt-1"
              :model-value="nutritionProfile.goalWeightKg"
              :min="30"
              :max="300"
              aria-label="Goal weight"
              @commit="(v) => setNutrition({ goalWeightKg: v })"
            />
          </label>
          <label>
            <span class="label">Lose per week</span>
            <select
              class="field mt-1"
              :value="nutritionProfile.ratePerWeekKg"
              aria-label="Weight loss per week"
              @change="setNutrition({ ratePerWeekKg: parseFloat(($event.target as HTMLSelectElement).value) })"
            >
              <option v-for="r in RATES" :key="r" :value="r">{{ r === 0 ? 'Maintain' : `${r} kg` }}</option>
            </select>
          </label>
        </div>
        <div class="flex items-center justify-between gap-3">
          <span>Calorie target</span>
          <div class="flex gap-1">
            <button type="button" class="chip" :aria-pressed="nutritionProfile.targetMode === 'adaptive'" @click="setNutrition({ targetMode: 'adaptive' })">Adaptive</button>
            <button type="button" class="chip" :aria-pressed="nutritionProfile.targetMode === 'manual'" @click="setNutrition({ targetMode: 'manual' })">Fixed</button>
          </div>
        </div>
        <label v-if="nutritionProfile.targetMode === 'manual'" class="flex items-center justify-between gap-3">
          <span>Daily calories</span>
          <NumField
            class="w-28 text-center"
            inputmode="numeric"
            placeholder="kcal"
            :model-value="nutritionProfile.manualKcal"
            :min="800"
            :max="6000"
            aria-label="Daily calories"
            @commit="(v) => setNutrition({ manualKcal: v })"
          />
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label>
            <span class="label">Protein (g per kg)</span>
            <NumField
              class="mt-1"
              :model-value="nutritionProfile.proteinPerKg"
              required
              :min="0.8"
              :max="3.5"
              @commit="(v) => v !== undefined && setNutrition({ proteinPerKg: v })"
            />
          </label>
          <label>
            <span class="label">Fat (% of kcal)</span>
            <NumField
              class="mt-1"
              inputmode="numeric"
              :model-value="Math.round(nutritionProfile.fatPct * 100)"
              required
              :min="15"
              :max="50"
              @commit="(v) => v !== undefined && setNutrition({ fatPct: v / 100 })"
            />
          </label>
        </div>
        <div v-if="nutritionPlan.tdee || nutritionPlan.target" class="rounded-xl bg-surface-2 p-3 text-sm">
          <div v-if="nutritionPlan.tdee" class="flex justify-between">
            <span class="text-muted">Maintenance estimate</span>
            <span class="tabular font-semibold">{{ Math.round(nutritionPlan.tdee.tdee) }} kcal</span>
          </div>
          <div v-if="nutritionPlan.target" class="flex justify-between">
            <span class="text-muted">Daily target</span>
            <span class="tabular font-semibold">
              {{ nutritionPlan.target.kcal }} kcal · P {{ nutritionPlan.target.protein }} · C {{ nutritionPlan.target.carbs }} · F {{ nutritionPlan.target.fat }}
            </span>
          </div>
        </div>
        <p class="text-xs text-muted">
          Adaptive: starts from a formula estimate (Mifflin-St Jeor × activity). After a week or two of logging food and weighing in,
          it learns your real maintenance from what you ate and how your weight trend moved. Weight loss is capped at 1% of bodyweight per week,
          and the target never drops below {{ settings.sex === 'female' ? '1,200' : '1,500' }} kcal or your basal metabolic rate.
        </p>
      </div>
    </section>

    <section>
      <h2 class="label mb-2">Available plates (per side)</h2>
      <div class="card flex flex-wrap gap-2 p-4">
        <button v-for="p in ALL_PLATES" :key="p" type="button" class="chip tabular" :aria-pressed="settings.plates.includes(p)" @click="togglePlate(p)">
          {{ p }} kg
        </button>
      </div>
    </section>

    <section>
      <h2 class="label mb-2">Rest timer</h2>
      <div class="card space-y-3 p-4">
        <div class="flex items-center justify-between gap-3">
          <label class="flex items-center gap-3">
            <input type="checkbox" class="h-5 w-5 accent-amber-500" :checked="settings.sound" @change="updateSettings({ sound: ($event.target as HTMLInputElement).checked })" />
            Beep when rest is over
          </label>
          <button
            type="button"
            class="btn btn-sm"
            @click="testSounds({ countdown: settings.countdownBeeps !== false })"
          >
            Test
          </button>
        </div>
        <label class="flex items-center gap-3" :class="settings.sound ? '' : 'opacity-50'">
          <input
            type="checkbox"
            class="h-5 w-5 accent-amber-500"
            :disabled="!settings.sound"
            :checked="settings.countdownBeeps !== false"
            @change="updateSettings({ countdownBeeps: ($event.target as HTMLInputElement).checked })"
          />
          3-2-1 countdown beeps
        </label>
      </div>
      <p class="mt-1 px-1 text-xs text-muted">
        Sounds play while the app is open (the screen stays on during workouts) and mix with your music instead of pausing it. Like other
        app sounds they follow the silent switch. iOS pauses
        web apps when the phone is locked or you switch apps, so there's no sound then, but the timer is still correct when you come back.
      </p>
    </section>

    <section>
      <h2 class="label mb-2">Data</h2>
      <div class="card space-y-3 p-4">
        <p class="text-sm text-muted">
          All data is stored only on this device<span v-if="persisted === true"> (persistent storage granted)</span>. Export a backup regularly.
        </p>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn" @click="doExport">Export backup</button>
          <label class="btn">
            Import backup
            <input type="file" accept="application/json,.json" class="hidden" @change="doImport" />
          </label>
          <button type="button" class="btn" @click="doDemo">Load demo data</button>
          <button type="button" class="btn btn-danger" @click="doReset">Reset all</button>
        </div>
      </div>
    </section>

    <p class="pb-4 text-center text-xs text-muted">Strength 5x5 · v0.1 · StrongLifts-style progression</p>
  </div>
</template>
