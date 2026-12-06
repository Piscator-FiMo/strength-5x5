import { onMounted, onUnmounted } from 'vue';

/** Keep the screen on while the component is mounted (re-acquired when returning to the app). */
export function useWakeLock() {
  let lock: WakeLockSentinel | null = null;
  const acquire = async () => {
    if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      /* not allowed (e.g. low battery) */
    }
  };
  onMounted(() => {
    void acquire();
    document.addEventListener('visibilitychange', acquire);
  });
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', acquire);
    void lock?.release().catch(() => {});
    lock = null;
  });
}
