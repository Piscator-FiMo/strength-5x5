// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { describe, expect, it, beforeAll, vi } from 'vitest';

vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option', 'autoresize'], template: '<div class="vchart-stub" />' },
}));
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { nextTick, type Component } from 'vue';
import { db } from '../db/db';
import { loadDemoData, resetAll, saveNutritionProfile, saveSettings } from '../db/repo';
import { DEFAULT_NUTRITION, DEFAULT_SETTINGS, SEED_EXERCISES, SEED_TEMPLATES, defaultProgram } from '../db/seed';
import { foodEntries, foods, isLoaded, weighIns } from '../db/store';
import { nutritionPlan } from '../composables/nutritionPlan';

async function until(cond: () => boolean) {
  for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!cond()) throw new Error('timeout');
}

async function render(comp: Component, props: Record<string, unknown> = {}, path = '/') {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div/>' } }] });
  await router.push(path);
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

describe('food pages render with demo data', () => {
  beforeAll(async () => {
    await db.open();
    await resetAll();
    await saveSettings({ ...DEFAULT_SETTINGS, sex: 'male' });
    await saveNutritionProfile({ ...DEFAULT_NUTRITION, heightCm: 180, birthYear: 1990, goalWeightKg: 78 });
    await loadDemoData(SEED_EXERCISES, SEED_TEMPLATES, defaultProgram());
    await until(() => isLoaded.value && foodEntries.value.length > 100 && weighIns.value.length > 20 && foods.value.length > 0);
  });

  it('learns maintenance from the demo log (hidden truth: 2850 kcal)', () => {
    const p = nutritionPlan.value;
    expect(p.tdee?.source).toBe('adaptive');
    expect(p.tdee!.tdee).toBeGreaterThan(2500);
    expect(p.tdee!.tdee).toBeLessThan(3200);
    expect(p.rate!).toBeLessThan(0);
    expect(p.target!.kcal).toBeLessThan(p.tdee!.tdee);
  });

  const pages: [string, () => Promise<{ default: Component }>, string[], Record<string, unknown>?][] = [
    ['Food day', () => import('./Food.vue'), ['Remaining', 'Breakfast', 'Snacks', 'Weight', 'Foods & recipes']],
    ['Add food', () => import('./FoodAdd.vue'), ['Add to', 'Recent', 'Rolled oats', 'Quick add kcal']],
    ['Library', () => import('./FoodLibrary.vue'), ['New recipe', 'Recipes']],
    ['Food editor', () => import('./FoodEditor.vue'), ['Edit food', 'Calories'], { id: 'demo-oats' }],
    ['Recipe editor', () => import('./RecipeEditor.vue'), ['New recipe', 'Ingredients', 'Cooked weight'], { id: 'new' }],
    ['Nutrition tab', () => import('./progress/NutritionTab.vue'), ['Weight', 'Calories', 'Maintenance', 'Weekly averages']],
    ['Settings', () => import('./Settings.vue'), ['Nutrition', 'Daily target', 'Maintenance estimate']],
    ['Today', () => import('./Home.vue'), ['Food today']],
  ];

  for (const [name, load, texts, props] of pages) {
    it(`renders ${name} without errors`, async () => {
      const { w, errors } = await render((await load()).default, props);
      expect(errors).toEqual([]);
      for (const t of texts) expect(w.text()).toContain(t);
    });
  }
});
