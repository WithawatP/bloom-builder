'use client';

// Sound effects (M5.4), synthesised with the Web Audio API — no audio files. Three sounds, each with
// a few variants to choose from (try them at /dev/sounds in development):
// - `pop`: a short, clear click for a pressed button (under ~120 ms);
// - `chime`: two clear rising notes for picking a flower / putting a stem in the bouquet;
// - `celebrate`: a bright, soft flourish (0.6–1.2 s) for starting a bouquet, placing an order and
//   paying — kept for those moments so it stays special.
// The AudioContext is created on the first sound, which only ever plays from a user action (click,
// drop), so browsers allow it and nothing is created for visitors who never press anything.
// Quiet (30% into a limiter, +3 dB after it = about 42% overall), never on hover, rate-limited so
// fast clicking does not pile up, never in /admin, and nothing at all while sound is off.
import { soundEnabled } from './settings';
import { POP, CHIME, CELEBRATE } from './synths';

export type SoundName = 'pop' | 'chime' | 'celebrate';

/** Level into the limiter (M5.4: 30%). Unchanged, so the limiter shapes every sound as before. */
export const INPUT_VOLUME = 0.3;

/**
 * Gain after the limiter (M5.4 polish): +3 dB for every sound alike, so their balance stays the
 * same. Raising INPUT_VOLUME instead would make the limiter squeeze the louder sounds harder.
 */
export const OUTPUT_GAIN_DB = 3;

export const OUTPUT_GAIN = 10 ** (OUTPUT_GAIN_DB / 20);

/** Overall volume: about 42% (0.3 × +3 dB). */
export const MASTER_VOLUME = INPUT_VOLUME * OUTPUT_GAIN;

/** A sound does not play again within this many ms of itself. */
export const MIN_GAP_MS: Record<SoundName, number> = { pop: 70, chime: 140, celebrate: 600 };

/** At most this many sounds ring at once. */
export const MAX_VOICES = 3;

/** Draws one sound into `out` from context time `start`; returns when it ends (context time). */
export type Synth = (ctx: BaseAudioContext, out: AudioNode, start: number) => number;

/** Every variant of every sound, in the order /dev/sounds lists them. */
export const SOUND_VARIANTS = { pop: POP, chime: CHIME, celebrate: CELEBRATE } as const;

export type SoundVariant<N extends SoundName = SoundName> = keyof (typeof SOUND_VARIANTS)[N] &
  string;

/**
 * The variant each sound plays. Choosing another one = changing its single value here.
 * (M5.4 polish: the owner picked bubble for the click and the music box for celebrations.)
 */
export const DEFAULT_VARIANT: { [N in SoundName]: SoundVariant<N> } = {
  pop: 'bubble',
  chime: 'c6-g6',
  celebrate: 'music-box',
};

/** Development only: /dev/sounds can make this browser play another variant everywhere. */
export const VARIANT_OVERRIDE_KEY = 'bb_sound_variant';

function variantOverride(name: SoundName): string | null {
  // Compiled away in production builds (NODE_ENV is inlined), so the default always wins there.
  if (process.env.NODE_ENV !== 'development') return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(VARIANT_OVERRIDE_KEY) ?? '{}') as Record<
      string,
      unknown
    >;
    const id = saved[name];
    return typeof id === 'string' && id in SOUND_VARIANTS[name] ? id : null;
  } catch {
    return null;
  }
}

/** The variant `name` plays in this browser right now. */
export function activeVariant<N extends SoundName>(name: N): SoundVariant<N> {
  return (variantOverride(name) ?? DEFAULT_VARIANT[name]) as SoundVariant<N>;
}

/** Development only (/dev/sounds): play `variant` for `name` in this browser; null = default. */
export function setVariantOverride(name: SoundName, variant: string | null): void {
  if (process.env.NODE_ENV !== 'development') return;
  try {
    const saved = JSON.parse(window.localStorage.getItem(VARIANT_OVERRIDE_KEY) ?? '{}') as Record<
      string,
      unknown
    >;
    if (variant === null) delete saved[name];
    else saved[name] = variant;
    window.localStorage.setItem(VARIANT_OVERRIDE_KEY, JSON.stringify(saved));
  } catch {
    // Storage blocked: nothing to remember.
  }
}

function synthOf(name: SoundName, variant: string): Synth {
  const variants: Record<string, Synth> = SOUND_VARIANTS[name];
  return variants[variant] ?? variants[DEFAULT_VARIANT[name]]!;
}

/**
 * Input volume → a gentle limiter (so overlapping sounds never get loud) → +3 dB output gain.
 * Returns the input.
 */
export function connectOutput(ctx: BaseAudioContext): GainNode {
  const gain = ctx.createGain();
  gain.gain.value = INPUT_VOLUME;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -18;
  limiter.ratio.value = 6;
  const output = ctx.createGain();
  output.gain.value = OUTPUT_GAIN;
  gain.connect(limiter).connect(output).connect(ctx.destination);
  return gain;
}

type AudioContextClass = typeof AudioContext;

let context: AudioContext | null = null;

let master: GainNode | null = null;

const lastPlayed: Record<SoundName, number> = {
  pop: -Infinity,
  chime: -Infinity,
  celebrate: -Infinity,
};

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
    master = connectOutput(context);
  }
  if (context.state === 'suspended') void context.resume();
  return master ? { ctx: context, out: master } : null;
}

function inBackOffice(): boolean {
  return /^\/(?:[a-z]{2}\/)?admin(?:\/|$)/.test(window.location.pathname);
}

function sound(audio: { ctx: AudioContext; out: GainNode }, synth: Synth): void {
  const end = synth(audio.ctx, audio.out, audio.ctx.currentTime);
  voices += 1;
  window.setTimeout(
    () => {
      voices -= 1;
    },
    Math.max(0, (end - audio.ctx.currentTime) * 1000),
  );
}

/** Sent on `window` each time a sound really plays (lets the e2e see sounds without hearing). */
export const SOUND_EVENT = 'bb:sound';

export interface SoundEventDetail {
  name: SoundName;
  variant: string;
}

/** Plays a sound effect if sound is on; safe to call anywhere (it decides whether to play). */
export function playSound(name: SoundName): void {
  if (typeof window === 'undefined' || !soundEnabled() || inBackOffice()) return;
  const now = performance.now();
  if (now - lastPlayed[name] < MIN_GAP_MS[name] || voices >= MAX_VOICES) return;
  const audio = output();
  if (!audio) return;
  lastPlayed[name] = now;
  const variant = activeVariant(name);
  sound(audio, synthOf(name, variant));
  window.dispatchEvent(
    new CustomEvent<SoundEventDetail>(SOUND_EVENT, { detail: { name, variant } }),
  );
}

/**
 * /dev/sounds: plays one variant through the same output (master + limiter) on a listen button,
 * whatever the speaker setting and the rate limits say.
 */
export function previewSound(name: SoundName, variant: string): void {
  const audio = output();
  if (!audio || voices >= MAX_VOICES) return;
  sound(audio, synthOf(name, variant));
}

/** Renders one variant offline through the same output, for measuring its level. */
export async function renderSound(
  name: SoundName,
  variant: string,
  seconds = 1.5,
  sampleRate = 44_100,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  synthOf(name, variant)(ctx, connectOutput(ctx), 0);
  return ctx.startRendering();
}

/**
 * /dev/sounds: renders several sounds overlapping (each `at` seconds in) through one output, for
 * the loudest case the shop can make (MAX_VOICES at once).
 */
export async function renderMix(
  parts: readonly { name: SoundName; variant: string; at: number }[],
  seconds = 2,
  sampleRate = 44_100,
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  const out = connectOutput(ctx);
  for (const part of parts) synthOf(part.name, part.variant)(ctx, out, part.at);
  return ctx.startRendering();
}

/** Tests only: forget the context and the rate limits. */
export function resetSoundForTests(): void {
  context = null;
  master = null;
  voices = 0;
  lastPlayed.pop = -Infinity;
  lastPlayed.chime = -Infinity;
  lastPlayed.celebrate = -Infinity;
}
