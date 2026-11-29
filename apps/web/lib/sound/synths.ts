import { type Synth } from './engine';

interface ToneOptions {
  type?: OscillatorType;
  from: number;
  /** Glide to this pitch over `glide` seconds (default: 80% of the length). */
  to?: number;
  glide?: number;
  start: number;
  attack: number;
  length: number;
  peak: number;
}

/** One enveloped oscillator into `out`; returns when it ends (seconds, context time). */
function tone(ctx: BaseAudioContext, out: AudioNode, o: ToneOptions): number {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.from, o.start);
  if (o.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(o.to, o.start + (o.glide ?? o.length * 0.8));
  }
  gain.gain.setValueAtTime(0.0001, o.start);
  gain.gain.exponentialRampToValueAtTime(o.peak, o.start + o.attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, o.start + o.length);
  osc.connect(gain).connect(out);
  osc.start(o.start);
  osc.stop(o.start + o.length + 0.02);
  return o.start + o.length;
}

/** A filter between the voices and `out` (low-pass takes the edge off anything bright). */
function filter(
  ctx: BaseAudioContext,
  out: AudioNode,
  type: BiquadFilterType,
  frequency: number,
): BiquadFilterNode {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.connect(out);
  return node;
}

/** A soft, high blip: the "twinkle" in the celebrations. */
function sparkle(ctx: BaseAudioContext, out: AudioNode, start: number, frequency: number): number {
  return tone(ctx, out, { from: frequency, start, attack: 0.004, length: 0.09, peak: 0.083 });
}

// ── pop: a press ─────────────────────────────────────────────────────────────────────────────

export const POP = {
  /** A small bubble whose pitch rises (≈500 → 1150 Hz), round and light. */
  bubble: (ctx, out, t) => {
    const soft = filter(ctx, out, 'lowpass', 3200);
    tone(ctx, soft, {
      type: 'triangle',
      from: 500,
      to: 1150,
      glide: 0.06,
      start: t,
      attack: 0.005,
      length: 0.06,
      peak: 0.136,
    });
    return tone(ctx, soft, {
      from: 500,
      to: 1150,
      glide: 0.06,
      start: t,
      attack: 0.005,
      length: 0.095,
      peak: 0.85,
    });
  },
  /** A light tap on a glass: E6 with a faint bell partial that dies at once. */
  glass: (ctx, out, t) => {
    const soft = filter(ctx, out, 'lowpass', 5000);
    tone(ctx, soft, { from: 1318.5 * 2.76, start: t, attack: 0.002, length: 0.035, peak: 0.093 });
    return tone(ctx, soft, { from: 1318.5, start: t, attack: 0.002, length: 0.11, peak: 0.78 });
  },
  /** A marimba knock: G5 with its 4th partial for the wooden attack. */
  marimba: (ctx, out, t) => {
    const soft = filter(ctx, out, 'lowpass', 4000);
    tone(ctx, soft, { from: 784 * 4, start: t, attack: 0.002, length: 0.03, peak: 0.13 });
    tone(ctx, soft, {
      type: 'triangle',
      from: 784,
      start: t,
      attack: 0.002,
      length: 0.08,
      peak: 0.16,
    });
    return tone(ctx, soft, { from: 784, start: t, attack: 0.002, length: 0.115, peak: 0.79 });
  },
  /** The first pop (M5.4): a falling sine through a low-pass, softer and lower. For comparison. */
  'soft-pop': (ctx, out, t) =>
    tone(ctx, filter(ctx, out, 'lowpass', 1600), {
      from: 620,
      to: 230,
      start: t,
      attack: 0.004,
      length: 0.1,
      peak: 0.9,
    }),
} satisfies Record<string, Synth>;

// ── chime: a flower ──────────────────────────────────────────────────────────────────────────

export const CHIME = {
  /** C6 then G6 (a fifth up), each a sine with a faint octave on top: bright, glassy. */
  'c6-g6': (ctx, out, t) => {
    let end = t;
    [1046.5, 1568].forEach((frequency, i) => {
      const start = t + i * 0.085;
      end = Math.max(
        end,
        tone(ctx, out, { from: frequency, start, attack: 0.006, length: 0.38, peak: 0.45 }),
        tone(ctx, out, { from: frequency * 2, start, attack: 0.004, length: 0.18, peak: 0.08 }),
      );
    });
    return end;
  },
} satisfies Record<string, Synth>;

// ── celebrate: start, order placed, paid ─────────────────────────────────────────────────────

export const CELEBRATE = {
  /** C major rising C5 E5 G5 C6, then six soft high twinkles. About 0.85 s. */
  'sparkle-arpeggio': (ctx, out, t) => {
    let end = t;
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => {
      const start = t + i * 0.085;
      tone(ctx, out, { from: frequency * 2, start, attack: 0.004, length: 0.2, peak: 0.048 });
      end = Math.max(
        end,
        tone(ctx, out, { from: frequency, start, attack: 0.008, length: 0.55, peak: 0.36 }),
      );
    });
    const shine = filter(ctx, out, 'lowpass', 6000);
    (
      [
        [0.3, 2637],
        [0.38, 3136],
        [0.47, 2093],
        [0.55, 2794],
        [0.66, 3520],
        [0.76, 2349],
      ] as const
    ).forEach(([at, frequency]) => {
      end = Math.max(end, sparkle(ctx, shine, t + at, frequency));
    });
    return end;
  },
  /** A music box: G major G5 B5 D6 G6 with bright tines, and the top note again, softly. ~1.05 s. */
  'music-box': (ctx, out, t) => {
    let end = t;
    const tine = (start: number, frequency: number, peak: number, length: number) => {
      tone(ctx, out, { from: frequency * 3, start, attack: 0.002, length: 0.12, peak: peak * 0.2 });
      return tone(ctx, out, { from: frequency, start, attack: 0.003, length, peak });
    };
    [783.99, 987.77, 1174.66, 1567.98].forEach((frequency, i) => {
      end = Math.max(end, tine(t + i * 0.11, frequency, 0.3, 0.6));
    });
    return Math.max(end, tine(t + 0.6, 1567.98, 0.13, 0.45));
  },
  /** A harp: a quick run up F pentatonic, then a soft F major chord blooms. ~1.05 s. */
  'harp-bloom': (ctx, out, t) => {
    let end = t;
    const pluck = filter(ctx, out, 'lowpass', 3500);
    [698.46, 783.99, 880, 1046.5, 1174.66, 1396.91].forEach((frequency, i) => {
      end = Math.max(
        end,
        tone(ctx, pluck, {
          type: 'triangle',
          from: frequency,
          start: t + i * 0.045,
          attack: 0.003,
          length: 0.4,
          peak: 0.31,
        }),
      );
    });
    [698.46, 880, 1046.5].forEach((frequency) => {
      end = Math.max(
        end,
        tone(ctx, out, {
          from: frequency,
          start: t + 0.3,
          attack: 0.08,
          length: 0.75,
          peak: 0.145,
        }),
      );
    });
    (
      [
        [0.5, 2793.83],
        [0.7, 3520],
      ] as const
    ).forEach(([at, frequency]) => {
      end = Math.max(end, sparkle(ctx, out, t + at, frequency));
    });
    return end;
  },
} satisfies Record<string, Synth>;
