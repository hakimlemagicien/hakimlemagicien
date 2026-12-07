const SOUNDS_ENABLED_KEY = "hakim_water_sounds";

let audioContext: AudioContext | null = null;
let primed = false;

function soundsEnabled() {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(SOUNDS_ENABLED_KEY) !== "false";
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioContext) {
    try {
      audioContext = new AudioContext();
    } catch {
      return null;
    }
  }
  return audioContext;
}

export function primeWaterAudio() {
  if (!soundsEnabled()) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === "suspended") void ctx.resume();
  primed = true;
}

/**
 * Soft water drop ("plip"), 2026-12-07: a short sine whose pitch jumps up quickly — the
 * sound of a drop hitting water — with a gentle decay. Replaces the old noise "pour",
 * which the owner found harsh. Synthesized, no licensed asset.
 */
function drop(ctx: AudioContext, time: number, base: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 2600;
  osc.type = "sine";
  osc.frequency.setValueAtTime(base, time);
  osc.frequency.exponentialRampToValueAtTime(base * 2.6, time + 0.045);
  osc.frequency.exponentialRampToValueAtTime(base * 2.1, time + 0.16);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.21);
}

/** Two soft drops, the second a little lower and quieter — calm reminder. */
function gentleDrops(ctx: AudioContext, time: number) {
  drop(ctx, time, 420, 0.07);
  drop(ctx, time + 0.22, 360, 0.05);
}

export function playWaterDropSound() {
  if (!soundsEnabled()) return;
  primeWaterAudio();
  const ctx = getContext();
  if (!ctx) return;
  drop(ctx, ctx.currentTime, 440, 0.07);
}

export function playGoalSplashSound() {
  if (!soundsEnabled()) return;
  primeWaterAudio();
  const ctx = getContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  drop(ctx, t, 380, 0.06);
  drop(ctx, t + 0.14, 460, 0.06);
  drop(ctx, t + 0.3, 540, 0.055);
}

export function playWaterReminderSound() {
  if (!soundsEnabled() || !primed) return;
  const ctx = getContext();
  if (!ctx || ctx.state === "suspended") return;
  gentleDrops(ctx, ctx.currentTime);
}
