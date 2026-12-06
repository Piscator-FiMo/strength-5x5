// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { describe, expect, it, beforeAll, vi } from 'vitest';

// ECharts needs a real canvas; replace the chart component with a stub.
vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option', 'autoresize'], template: '<div class="vchart-stub" />' },
}));
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { nextTick, type Component } from 'vue';
import { db } from '../../db/db';
import { loadDemoData, resetAll, saveSettings } from '../../db/repo';
import { SEED_EXERCISES, SEED_TEMPLATES, defaultProgram, DEFAULT_SETTINGS } from '../../db/seed';
import { doneSessions, isLoaded } from '../../db/store';

async function until(cond: () => boolean) {
  for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!cond()) throw new Error('timeout');
}

async function render(comp: Component, props: Record<string, unknown> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] });
  await router.push('/');
  const errors: unknown[] = [];
  const w = mount(comp, {
    props,
    global: {
      plugins: [router],
      stubs: { RouterLink: { template: '<a><slot/></a>' } },
      config: { errorHandler: (e) => errors.push(e), warnHandler: () => {} },
    },
  });
  await flushPromises();
  await nextTick();
  return { w, errors };
}

describe('progress pages render with demo data', () => {
  beforeAll(async () => {
    await db.open();
    await resetAll();
    await loadDemoData(SEED_EXERCISES, SEED_TEMPLATES, defaultProgram());
    await saveSettings({ ...DEFAULT_SETTINGS, sex: 'male' });
    await until(() => isLoaded.value && doneSessions.value.length > 20);
  });

  const pages: [string, () => Promise<{ default: Component }>, string[]][] = [
    ['Overview', () => import('./OverviewTab.vue'), ['Strength total', 'All lifts', 'Training calendar', 'Streak']],
    ['Lifts', () => import('./LiftsTab.vue'), ['progression', 'Goal', 'Since start']],
    ['Records', () => import('./RecordsTab.vue'), ['Personal bests', 'Milestones', 'Record timeline']],
    ['Body', () => import('./BodyTab.vue'), ['Bodyweight', 'Relative strength', 'Squat']],
    ['Fatigue', () => import('./FatigueTab.vue'), ['Fatigue', 'Mesocycles']],
    ['Analytics shell', () => import('../Analytics.vue'), ['Overview', 'Records']],
  ];

  for (const [name, load, texts] of pages) {
    it(`renders ${name} without errors`, async () => {
      const { w, errors } = await render((await load()).default);
      expect(errors).toEqual([]);
      for (const t of texts) expect(w.text()).toContain(t);
      if (name !== 'Records' && name !== 'Analytics shell') expect(w.findAll('.vchart-stub').length).toBeGreaterThan(0);
    });
  }

  it('shows achievements on a session summary', async () => {
    const SessionDetail = (await import('../SessionDetail.vue')).default;
    const last = doneSessions.value[doneSessions.value.length - 1];
    const { w, errors } = await render(SessionDetail, { id: doneSessions.value[0].id });
    expect(errors).toEqual([]);
    expect(w.text()).toContain('Achievements');
    expect(w.text()).toContain('First workout');
    const r2 = await render(SessionDetail, { id: last.id });
    expect(r2.errors).toEqual([]);
    expect(r2.w.text()).toContain('Next time');
  });

  it('renders the empty state', async () => {
    await db.sessions.clear();
    await until(() => doneSessions.value.length === 0);
    const { w, errors } = await render((await import('../Analytics.vue')).default);
    expect(errors).toEqual([]);
    expect(w.text()).toContain('Log a few workouts');
  });
});
