<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { activeSession, doneSessions, exercises, program, sessions, templates, exerciseName } from '../db/store';
import { nextTemplate, planWorkout } from '../domain/recommendations';
import { entryResult } from '../domain/progression';
import { startSession } from '../db/repo';
import PageHeader from '../components/PageHeader.vue';
import ReadinessBadge from '../components/ReadinessBadge.vue';
import AdviceList from '../components/AdviceList.vue';
import DaySummary from '../components/food/DaySummary.vue';
import { nutritionPlan, todayKey } from '../composables/nutritionPlan';
import { foodEntries } from '../db/store';
import { ZERO } from '../domain/nutrition';

const router = useRouter();
const picked = ref<string | null>(null);
const deloadOverride = ref<boolean | undefined>(undefined);

const suggested = computed(() => nextTemplate(program.value, templates.value, sessions.value));
const template = computed(() => templates.value.find((t) => t.id === picked.value) ?? suggested.value);
const plan = computed(() =>
  template.value
    ? planWorkout(template.value, { exercises: exercises.value, templates: templates.value, program: program.value, sessions: sessions.value }, deloadOverride.value)
    : null,
);

const last = computed(() => doneSessions.value[doneSessions.value.length - 1]);
const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

const isStandalone =
  (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
const installDismissed = ref(localStorageGet('installHintDismissed') === '1');
function dismissInstall() {
  installDismissed.value = true;
  try {
    localStorage.setItem('installHintDismissed', '1');
  } catch {
    /* ignore */
  }
}
function localStorageGet(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

const todayFood = computed(() => nutritionPlan.value.totals.get(todayKey()) ?? ZERO);
const showFood = computed(() => foodEntries.value.length > 0 || nutritionPlan.value.target !== null);

async function start() {
  if (!plan.value) return;
  await startSession(plan.value);
  router.push('/live');
}
</script>

<template>
  <PageHeader title="Today" :subtitle="today" />
  <div class="mx-auto max-w-xl space-y-4 px-4">
    <div v-if="!isStandalone && !installDismissed" class="card flex items-start gap-3 p-4 text-sm">
      <div class="flex-1">
        <div class="font-semibold">Install on your iPhone</div>
        <p class="text-muted">In Safari tap Share → <b>Add to Home Screen</b> for full-screen, offline use.</p>
      </div>
      <button class="text-muted" aria-label="Dismiss" @click="dismissInstall">✕</button>
    </div>

    <RouterLink v-if="activeSession" to="/live" class="card flex items-center justify-between border-accent p-4">
      <div>
        <div class="label text-accent">Workout in progress</div>
        <div class="text-lg font-bold">{{ activeSession.templateName }}</div>
      </div>
      <span class="btn btn-primary">Resume</span>
    </RouterLink>

    <template v-if="plan">
      <div class="card flex items-center justify-between gap-3 p-4">
        <ReadinessBadge :r="plan.readiness" />
        <div class="text-right">
          <div class="label">Mesocycle {{ plan.meso.cycle }}</div>
          <div class="tabular font-bold">
            Week {{ plan.meso.week }}/{{ plan.meso.totalWeeks }}
            <span v-if="plan.meso.isDeloadWeek" class="text-sky-400">· deload</span>
          </div>
        </div>
      </div>

      <section v-if="!activeSession" class="card p-4">
        <div class="mb-3 flex items-center justify-between">
          <div>
            <div class="label">Next workout</div>
            <div class="text-2xl font-bold">{{ plan.template.name }}</div>
          </div>
          <label class="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              class="h-5 w-5 accent-sky-400"
              :checked="plan.deload"
              @change="deloadOverride = ($event.target as HTMLInputElement).checked"
            />
            Deload
          </label>
        </div>

        <div v-if="templates.length > 1" class="mb-3 flex flex-wrap gap-2">
          <button
            v-for="t in templates"
            :key="t.id"
            type="button"
            class="chip"
            :aria-pressed="t.id === plan.template.id"
            @click="picked = t.id"
          >
            {{ t.name }}<span v-if="t.id === suggested?.id" class="opacity-70">★</span>
          </button>
        </div>

        <ul class="divide-y divide-line">
          <li v-for="it in plan.items" :key="it.exerciseId" class="flex items-center justify-between gap-3 py-3">
            <div class="min-w-0">
              <div class="font-semibold">{{ it.name }}</div>
              <div class="text-xs text-muted">{{ it.reason }}</div>
            </div>
            <div class="tabular shrink-0 text-right">
              <div class="text-xl font-bold">{{ it.weight }}<span class="text-sm text-muted"> kg</span></div>
              <div class="text-xs text-muted">{{ it.sets }}×{{ it.reps }}</div>
            </div>
          </li>
        </ul>
        <p v-if="!plan.items.length" class="py-4 text-center text-muted">This workout has no exercises. Add some under Workouts.</p>
        <button type="button" class="btn btn-primary mt-3 w-full py-4 text-lg" :disabled="!plan.items.length" @click="start">
          Start {{ plan.template.name }}
        </button>
      </section>

      <AdviceList :items="plan.advice" />
    </template>
    <p v-else class="card p-4 text-muted">Create a workout under <RouterLink to="/workouts" class="text-accent">Workouts</RouterLink> to get started.</p>

    <RouterLink v-if="showFood" to="/food" class="card block p-4" aria-label="Today's food">
      <div class="label mb-2">Food today</div>
      <DaySummary :eaten="todayFood" :target="nutritionPlan.target" compact />
    </RouterLink>

    <RouterLink v-if="last" :to="`/session/${last.id}`" class="card block p-4">
      <div class="label mb-1">Last session · {{ new Date(last.date).toLocaleDateString() }}</div>
      <div class="font-semibold">{{ last.templateName }}<span v-if="last.deload" class="text-sky-400"> · deload</span></div>
      <div class="mt-1 flex flex-wrap gap-x-4 text-sm">
        <span v-for="e in last.entries" :key="e.exerciseId" :class="entryResult(e) === 'success' ? 'text-ok' : entryResult(e) === 'fail' ? 'text-bad' : 'text-muted'">
          {{ exerciseName(e.exerciseId) }} {{ e.weight }}
        </span>
      </div>
    </RouterLink>
  </div>
</template>
