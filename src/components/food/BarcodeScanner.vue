<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { getDetector } from '../../data/barcode';

const emit = defineEmits<{ detected: [code: string]; close: [] }>();

const video = ref<HTMLVideoElement>();
const status = ref<'starting' | 'scanning' | 'error'>('starting');
const error = ref('');
const manual = ref('');
let stream: MediaStream | null = null;
let stopped = false;

async function start() {
  if (!navigator.mediaDevices?.getUserMedia) {
    fail('The camera is not available here. Type the barcode instead.');
    return;
  }
  try {
    const [detector, s] = await Promise.all([
      getDetector(),
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
    ]);
    stream = s;
    if (stopped) return stop();
    const v = video.value!;
    v.srcObject = s;
    await v.play();
    status.value = 'scanning';
    loop(detector);
  } catch (e) {
    const name = (e as Error).name;
    fail(
      name === 'NotAllowedError'
        ? 'Camera access was denied. Allow it in Settings → Safari → Camera, or type the barcode.'
        : 'Could not start the scanner. Type the barcode instead.',
    );
  }
}

async function loop(detector: Awaited<ReturnType<typeof getDetector>>) {
  while (!stopped) {
    const v = video.value;
    if (v && v.readyState >= 2) {
      try {
        const codes = await detector.detect(v);
        const code = codes.find((c) => /^\d{8,14}$/.test(c.rawValue))?.rawValue;
        if (code && !stopped) {
          navigator.vibrate?.(50);
          stop();
          emit('detected', code);
          return;
        }
      } catch {
        /* a frame failed; try the next one */
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}

function fail(msg: string) {
  status.value = 'error';
  error.value = msg;
  stop();
}

function stop() {
  stopped = true;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

function submitManual() {
  const code = manual.value.replace(/\D/g, '');
  if (code.length < 8) return;
  stop();
  emit('detected', code);
}

onMounted(start);
onBeforeUnmount(stop);
</script>

<template>
  <div class="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-label="Scan barcode">
    <div class="pt-safe flex items-center justify-between px-4 pb-3">
      <h2 class="text-lg font-bold">Scan barcode</h2>
      <button type="button" class="btn btn-sm" @click="stop(), emit('close')">Close</button>
    </div>
    <div class="relative flex-1 overflow-hidden">
      <video ref="video" class="h-full w-full object-cover" playsinline muted />
      <div v-if="status === 'scanning'" class="pointer-events-none absolute inset-0 grid place-items-center">
        <div class="h-32 w-72 rounded-2xl border-2 border-accent/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
      </div>
      <p v-if="status === 'starting'" class="absolute inset-0 grid place-items-center text-muted">Starting camera…</p>
      <p v-if="status === 'error'" class="absolute inset-x-6 top-1/3 text-center text-sm text-muted">{{ error }}</p>
    </div>
    <form class="pb-safe flex gap-2 bg-surface p-4" @submit.prevent="submitManual">
      <input v-model="manual" class="field tabular flex-1" inputmode="numeric" placeholder="Or type the barcode" aria-label="Barcode" />
      <button type="submit" class="btn btn-primary" :disabled="manual.replace(/\D/g, '').length < 8">Look up</button>
    </form>
  </div>
</template>
