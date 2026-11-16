import { describe, expect, it } from 'vitest';
import {
  BOB,
  CAMERA_RULES,
  cameraModeFor,
  COMPACT_ROTATE_STEPS,
  nextCompactStep,
  nextDesktopAzimuth,
  resetAzimuth,
  shouldBob,
  wrapAngle,
} from './camera-config';

const deg = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => Math.round((r * 180) / Math.PI);

describe('camera rules by screen size', () => {
  it('is compact below 1024px and desktop from 1024px', () => {
    expect(cameraModeFor(375)).toBe('compact');
    expect(cameraModeFor(1023)).toBe('compact');
    expect(cameraModeFor(1024)).toBe('desktop');
    expect(cameraModeFor(1920)).toBe('desktop');
  });

  it('compact: ±25° horizontally, ±10° vertically', () => {
    const { compact } = CAMERA_RULES;
    expect(toDeg(compact.minAzimuth)).toBe(-25);
    expect(toDeg(compact.maxAzimuth)).toBe(25);
    expect(toDeg(compact.maxPolar - compact.minPolar)).toBe(20);
  });

  it('desktop: free horizontal orbit, never top-down and never from below', () => {
    const { desktop } = CAMERA_RULES;
    expect(desktop.minAzimuth).toBe(Number.NEGATIVE_INFINITY);
    expect(desktop.maxAzimuth).toBe(Number.POSITIVE_INFINITY);
    expect(desktop.minPolar).toBeGreaterThan(deg(30));
    expect(desktop.maxPolar).toBeLessThanOrEqual(deg(90));
    expect(desktop.minZoom).toBeLessThan(1);
    expect(desktop.maxZoom).toBeGreaterThan(1);
  });

  it('compact rotate cycles 0 → +25° → −25° → 0', () => {
    let step = 0;
    const seen = [];
    for (let i = 0; i < 4; i++) {
      step = nextCompactStep(step);
      seen.push(toDeg(COMPACT_ROTATE_STEPS[step]!));
    }
    expect(seen).toEqual([25, -25, 0, 25]);
  });

  it('desktop rotate turns +90° each press, snapping from a dragged angle', () => {
    let azimuth = 0;
    const seen = [];
    for (let i = 0; i < 5; i++) {
      azimuth = nextDesktopAzimuth(azimuth);
      seen.push(toDeg(azimuth));
    }
    expect(seen).toEqual([90, 180, 270, 360, 450]);
    expect(toDeg(nextDesktopAzimuth(deg(100)))).toBe(180);
    expect(toDeg(nextDesktopAzimuth(deg(-170)))).toBe(-90);
  });

  it('reset goes back to the front the short way', () => {
    expect(toDeg(resetAzimuth(deg(270)))).toBe(360);
    expect(toDeg(resetAzimuth(deg(-100)))).toBe(0);
    expect(toDeg(resetAzimuth(deg(170)))).toBe(0);
    expect(toDeg(wrapAngle(deg(540)))).toBe(180);
  });
});

describe('floating bouquet', () => {
  const desktop = { mode: 'desktop' as const, reducedMotion: false, hidden: false, idleMs: 0 };

  it('drifts on desktop right after an interaction', () => {
    expect(shouldBob(desktop)).toBe(true);
    expect(shouldBob({ ...desktop, idleMs: BOB.idleMs - 1 })).toBe(true);
  });

  it('stays still on phones and tablets', () => {
    expect(shouldBob({ ...desktop, mode: 'compact' })).toBe(false);
  });

  it('stops in a hidden tab, after 8s idle and under reduced motion', () => {
    expect(BOB.idleMs).toBe(8000);
    expect(shouldBob({ ...desktop, hidden: true })).toBe(false);
    expect(shouldBob({ ...desktop, idleMs: BOB.idleMs })).toBe(false);
    expect(shouldBob({ ...desktop, reducedMotion: true })).toBe(false);
  });
});
