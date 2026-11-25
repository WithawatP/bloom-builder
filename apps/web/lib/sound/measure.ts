// How loud a rendered sound effect is (/dev/sounds and its e2e). Used only in development.
//
// `loudness` is K-weighted RMS (the ITU-R BS.1770 / LUFS pre-filter: a +4 dB high shelf near
// 1.7 kHz and a low cut), measured over the part of the sound that rings (until it falls 30 dB
// under its peak), so a 0.1 s click and a 1 s flourish compare fairly and a bright tone counts as
// louder than a dull one at the same level, as ears hear it.

type Stage = [number, number, number, number, number];

/** BS.1770 K-weighting at 48 kHz: [b0, b1, b2, a1, a2] per stage. */
const K_WEIGHTING_48K: Stage[] = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  [1, -2, 1, -1.99004745483398, 0.99007225036621],
];
export const MEASURE_SAMPLE_RATE = 48_000;

function biquad(input: Float32Array, [b0, b1, b2, a1, a2]: Stage): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i]!;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
  return out;
}

export interface Loudness {
  /** K-weighted RMS while it rings, dB (LUFS-like: -0.691 + 10·log10(mean square)). */
  loudnessDb: number;
  /** Highest sample, dBFS. */
  peakDb: number;
  /** How long it rings above peak − 30 dB, ms. */
  lengthMs: number;
}

const db = (amplitude: number) => 20 * Math.log10(Math.max(amplitude, 1e-9));

/** Measures mono samples rendered at MEASURE_SAMPLE_RATE. */
export function measureLoudness(samples: Float32Array): Loudness {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const floor = peak * 10 ** (-30 / 20);
  let end = 0;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (Math.abs(samples[i]!) > floor) {
      end = i + 1;
      break;
    }
  }
  const weighted = K_WEIGHTING_48K.reduce(biquad, samples);
  let sum = 0;
  for (let i = 0; i < end; i++) sum += weighted[i]! ** 2;
  const meanSquare = end > 0 ? sum / end : 0;
  return {
    loudnessDb: -0.691 + 10 * Math.log10(Math.max(meanSquare, 1e-18)),
    peakDb: db(peak),
    lengthMs: (end / MEASURE_SAMPLE_RATE) * 1000,
  };
}
