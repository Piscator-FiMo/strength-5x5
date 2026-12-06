/**
 * Rest-timer sounds via Web Audio.
 *
 * iOS specifics:
 * - Audio only plays after a user gesture → `unlockAudio()` on taps.
 * - The AudioContext gets suspended/"interrupted" when the app is backgrounded → `ensureContext()`
 *   resumes or recreates it before every sound.
 * - Never take audio focus: the Audio Session API (Safari 17+) is set to 'ambient', so beeps mix with
 *   music from other apps instead of pausing it. Consequence: the silent switch mutes the beeps.
 */

type AudioSession = { type: string };
type SoundLog = { kind: string; at: number }[];

let ctx: AudioContext | null = null;

const audioSession = (): AudioSession | undefined => (navigator as Navigator & { audioSession?: AudioSession }).audioSession;
/** Test hook: Playwright installs `window.__soundLog` to observe what would be played. */
const log = (kind: string) => (window as Window & { __soundLog?: SoundLog }).__soundLog?.push({ kind, at: Date.now() });

/** Mix with other audio (music keeps playing). */
function mixWithOthers() {
  const s = audioSession();
  if (s && s.type !== 'ambient') {
    try {
      s.type = 'ambient';
    } catch {
      /* ignore */
    }
  }
}

function ensureContext(): AudioContext | null {
  mixWithOthers();
  try {
    const state = ctx?.state as string | undefined;
    if (!ctx || state === 'closed' || state === 'interrupted') {
      void ctx?.close().catch(() => {});
      ctx = new AudioContext();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        ctx = null;
      });
    }
    return ctx;
  } catch {
    return null;
  }
}

/** Call from user gestures: iOS only allows audio output after one. Cheap when already running. */
export function unlockAudio() {
  if (ctx?.state === 'running') return;
  const c = ensureContext();
  if (!c) return;
  try {
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
  } catch {
    /* ignore */
  }
}

function tone(c: AudioContext, out: AudioNode, at: number, freq: number, dur: number, peak: number, type: OscillatorType) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

function output(c: AudioContext): AudioNode {
  // Compressor lets us play loud without clipping on the small phone speaker.
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 6;
  comp.connect(c.destination);
  return comp;
}

/** Short blip for the 3-2-1 countdown. */
export function tick() {
  log('tick');
  const c = ensureContext();
  if (!c) return;
  tone(c, output(c), c.currentTime + 0.01, 660, 0.09, 0.6, 'triangle');
}

/** Rest is over: three beeps, the last one higher and longer. */
export function endBeep() {
  log('end');
  const c = ensureContext();
  if (c) {
    const out = output(c);
    const t0 = c.currentTime + 0.01;
    tone(c, out, t0, 880, 0.16, 0.9, 'triangle');
    tone(c, out, t0 + 0.25, 880, 0.16, 0.9, 'triangle');
    tone(c, out, t0 + 0.5, 1320, 0.4, 0.9, 'triangle');
  }
  navigator.vibrate?.([200, 100, 200]); // no-op on iOS
}

/** Preview for Settings: 3-2-1 countdown, then the end beep. */
export function testSounds(opts: { countdown: boolean }) {
  if (opts.countdown) [0, 1000, 2000].forEach((d) => setTimeout(tick, d));
  setTimeout(endBeep, opts.countdown ? 3000 : 0);
}
