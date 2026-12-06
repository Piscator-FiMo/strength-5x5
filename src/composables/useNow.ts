import { onScopeDispose, ref } from 'vue';

/** A ref holding Date.now(), refreshed every `interval` ms (and when the app becomes visible). */
export function useNow(interval = 250) {
  const now = ref(Date.now());
  const tick = () => (now.value = Date.now());
  const id = setInterval(tick, interval);
  document.addEventListener('visibilitychange', tick);
  onScopeDispose(() => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', tick);
  });
  return now;
}
