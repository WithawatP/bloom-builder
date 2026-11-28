import { describe, expect, it } from 'vitest';
import { MEASURE_SAMPLE_RATE, measureLoudness } from './measure';

const sine = (frequency: number, amplitude: number, seconds: number, tail = 0.5) => {
  const n = Math.round(seconds * MEASURE_SAMPLE_RATE);
  const out = new Float32Array(Math.round((seconds + tail) * MEASURE_SAMPLE_RATE));
  for (let i = 0; i < n; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * frequency * i) / MEASURE_SAMPLE_RATE);
  }
  return out;
};

describe('measureLoudness (/dev/sounds)', () => {
  it('a full-scale 997 Hz sine reads about -3 dB (the LUFS reference) with a 0 dBFS peak', () => {
    const level = measureLoudness(sine(997, 1, 1));
    expect(level.loudnessDb).toBeCloseTo(-3.0, 0);
    expect(level.peakDb).toBeCloseTo(0, 1);
  });

  it('measures only while it rings, so silence after it does not lower the level', () => {
    const short = measureLoudness(sine(997, 0.5, 0.1, 0));
    const withTail = measureLoudness(sine(997, 0.5, 0.1, 1));
    expect(withTail.loudnessDb).toBeCloseTo(short.loudnessDb, 1);
    expect(withTail.lengthMs).toBeCloseTo(100, -1);
  });

  it('half the amplitude is 6 dB quieter; a bright tone counts louder than a dull one', () => {
    expect(
      measureLoudness(sine(997, 1, 1)).loudnessDb - measureLoudness(sine(997, 0.5, 1)).loudnessDb,
    ).toBeCloseTo(6, 0);
    expect(measureLoudness(sine(3000, 0.5, 1)).loudnessDb).toBeGreaterThan(
      measureLoudness(sine(300, 0.5, 1)).loudnessDb,
    );
  });
});
