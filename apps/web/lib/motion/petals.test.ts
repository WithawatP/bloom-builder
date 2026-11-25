import { themeMotion } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import { petalCountFor, planPetals } from './petals';

/** A repeatable stand-in for Math.random. */
function seeded(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe('petal bursts (M5.4, DESIGN.md §8 `petals`)', () => {
  it('about 20 petals on a phone and 36 on a desktop, more as the screen widens', () => {
    expect(petalCountFor(375)).toBe(20);
    expect(petalCountFor(320)).toBe(20);
    expect(petalCountFor(390)).toBe(20);
    expect(petalCountFor(768)).toBeGreaterThan(20);
    expect(petalCountFor(768)).toBeLessThan(36);
    expect(petalCountFor(1280)).toBe(36);
    expect(petalCountFor(1920)).toBe(36);
  });

  it.each([
    [375, 812],
    [1440, 900],
  ])('covers the whole width at %ipx, never bunched in the middle', (width, height) => {
    const petals = planPetals(width, height, seeded());
    const count = petals.length;
    // One petal in every equal band across the screen.
    const bands = new Set(petals.map((p) => Math.floor(((p.x + p.size / 2) / width) * count)));
    expect(bands.size).toBe(count);
    const centres = petals.map((p) => p.x + p.size / 2);
    expect(Math.min(...centres)).toBeLessThan(width * 0.1);
    expect(Math.max(...centres)).toBeGreaterThan(width * 0.9);
    // Starts in the top third, falls a good part of the height.
    for (const p of petals) {
      expect(p.y).toBeLessThanOrEqual(height * 0.3);
      expect(p.fall).toBeGreaterThanOrEqual(height * 0.45);
    }
  });

  it('size, speed and spin vary from petal to petal, within the token', () => {
    const petals = planPetals(1440, 900, seeded(11));
    const base = themeMotion.durationMs.petals;
    expect(new Set(petals.map((p) => p.durationMs)).size).toBeGreaterThan(10);
    expect(new Set(petals.map((p) => Math.round(p.size))).size).toBeGreaterThan(4);
    expect(petals.some((p) => p.spin < 0) && petals.some((p) => p.spin > 0)).toBe(true);
    for (const p of petals) {
      expect(p.durationMs).toBeGreaterThanOrEqual(base * 0.75);
      expect(p.durationMs).toBeLessThanOrEqual(base * 1.2);
      expect(p.delayMs).toBeLessThanOrEqual(250);
      expect(p.size).toBeGreaterThanOrEqual(9);
      expect(p.size).toBeLessThanOrEqual(18);
    }
  });
});
