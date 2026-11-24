'use client';

// Sound effects (M5.4), synthesised with the Web Audio API — no audio files. Two sounds:
// - `pop`: a short, soft pop for a pressed button;
// - `chime`: two clear rising notes for picking a flower / putting a stem in the bouquet.
// The AudioContext is created on the first sound, which only ever plays from a user action (click,
// drop), so browsers allow it and nothing is created for visitors who never press anything.
// Quiet (master 30%), never on hover, rate-limited so fast clicking does not pile up, never in
// /admin, and nothing at all while sound is off.
import { soundEnabled } from './settings';

export type SoundName = 'pop' | 'chime';

/** Overall volume (M5.4: about 30%). */
export const MASTER_VOLUME = 0.3;
/** A sound does not play again within this many ms of itself. */
export const MIN_GAP_MS: Record<SoundName, number> = { pop: 70, chime: 140 };
/** At most this many sounds ring at once. */
export const MAX_VOICES = 3;

type AudioContextClass = typeof AudioContext;

let context: AudioContext | null = null;
let master: GainNode | null = null;
const lastPlayed: Record<SoundName, number> = { pop: -Infinity, chime: -Infinity };
let voices = 0;

function audioContextClass(): AudioContextClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & { webkitAudioContext?: AudioContextClass };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

function output(): { ctx: AudioContext; out: GainNode } | null {
  if (!context) {
    const Ctx = audioContextClass();
    if (!Ctx) return null;
    try {
      context = new Ctx();
    } catch {
      return null;
    }
    master = context.createGain();
    master.gain.value = MASTER_VOLUME;
    // A gentle limiter: overlapping sounds never get loud.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -18;
    limiter.ratio.value = 6;
    master.connect(limiter).connect(context.destination);
  }
  if (context.state === 'suspended') void context.resume();
  return master ? { ctx: context, out: master } : null;
}

function inBackOffice(): boolean {
  return /^\/(?:[a-z]{2}\/)?admin(?:\/|$)/.test(window.location.pathname);
}

/** One enveloped oscillator into `out`; returns when it ends (seconds, context time). */
function tone(
  ctx: AudioContext,
  out: AudioNode,
  {
    type,
    from,
    to,
    start,
    attack,
    length,
    peak,
  }: {
    type: OscillatorType;
    from: number;
    to?: number;
    start: number;
    attack: number;
    length: number;
    peak: number;
  },
): number {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(to, start + length * 0.8);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(start + length + 0.02);
  return start + length;
}

function pop(ctx: AudioContext, out: AudioNode): number {
  const t = ctx.currentTime;
  // A falling sine through a low-pass: round and soft, like a bubble.
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 1600;
  soft.connect(out);
  return tone(ctx, soft, {
    type: 'sine',
    from: 620,
    to: 230,
    start: t,
    attack: 0.004,
    length: 0.1,
    peak: 0.9,
  });
}

function chime(ctx: AudioContext, out: AudioNode): number {
  const t = ctx.currentTime;
  let end = t;
  // C6 then G6 (a fifth up), each a sine with a faint octave on top: bright, glassy.
  [1046.5, 1568].forEach((frequency, i) => {
    const start = t + i * 0.085;
    end = Math.max(
      end,
      tone(ctx, out, {
        type: 'sine',
        from: frequency,
        start,
        attack: 0.006,
        length: 0.38,
        peak: 0.45,
      }),
      tone(ctx, out, {
        type: 'sine',
        from: frequency * 2,
        start,
        attack: 0.004,
        length: 0.18,
        peak: 0.08,
      }),
    );
  });
  return end;
}

/** Plays a sound effect if sound is on; safe to call anywhere (it decides whether to play). */
export function playSound(name: SoundName): void {
  if (typeof window === 'undefined' || !soundEnabled() || inBackOffice()) return;
  const now = performance.now();
  if (now - lastPlayed[name] < MIN_GAP_MS[name] || voices >= MAX_VOICES) return;
  const audio = output();
  if (!audio) return;
  lastPlayed[name] = now;
  const end = (name === 'pop' ? pop : chime)(audio.ctx, audio.out);
  voices += 1;
  window.setTimeout(
    () => {
      voices -= 1;
    },
    Math.max(0, (end - audio.ctx.currentTime) * 1000),
  );
}

/** Tests only: forget the context and the rate limits. */
export function resetSoundForTests(): void {
  context = null;
  master = null;
  voices = 0;
  lastPlayed.pop = -Infinity;
  lastPlayed.chime = -Infinity;
}
