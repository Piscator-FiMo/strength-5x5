import { createApp } from 'vue';
import { registerSW } from 'virtual:pwa-register';
import App from './App.vue';
import { router } from './router';
import { unlockAudio } from './composables/useSound';
import './style.css';

registerSW({ immediate: true });

// Ask the browser not to evict our IndexedDB data under storage pressure.
navigator.storage?.persist?.().catch(() => {});

// iOS only allows audio after a user gesture, and suspends audio in the background:
// (re-)unlock on every tap (cheap when already running) and when returning to the app.
// Note: on iOS only touchend/click count as audio-unlocking gestures; pointerdown/touchstart don't.
for (const ev of ['touchend', 'click', 'keydown']) window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') unlockAudio();
});

createApp(App).use(router).mount('#root');
