import { createRouter, createWebHashHistory } from 'vue-router';
import Home from './pages/Home.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior: (to) => (to.hash ? { el: to.hash, top: 16 } : { top: 0 }),
  routes: [
    { path: '/', component: Home },
    { path: '/live', component: () => import('./pages/LiveSession.vue'), meta: { fullscreen: true } },
    { path: '/workouts', component: () => import('./pages/Workouts.vue') },
    { path: '/workouts/:id', component: () => import('./pages/TemplateEditor.vue'), props: true },
    { path: '/history', component: () => import('./pages/History.vue') },
    { path: '/session/:id', component: () => import('./pages/SessionDetail.vue'), props: true },
    { path: '/food', component: () => import('./pages/Food.vue') },
    { path: '/food/add', component: () => import('./pages/FoodAdd.vue'), meta: { fullscreen: true } },
    { path: '/food/library', component: () => import('./pages/FoodLibrary.vue') },
    { path: '/food/edit/:id', component: () => import('./pages/FoodEditor.vue'), props: true },
    { path: '/food/recipe/:id', component: () => import('./pages/RecipeEditor.vue'), props: true },
    { path: '/analytics', component: () => import('./pages/Analytics.vue') },
    { path: '/settings', component: () => import('./pages/Settings.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
