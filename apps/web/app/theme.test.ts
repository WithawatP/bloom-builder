// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  logoColors,
  themeColors,
  themeMotion,
  themeRadii,
  themeShadows,
} from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';

// globals.css and packages/shared/src/theme.ts hold the same tokens (DESIGN.md §11).
const css = readFileSync(fileURLToPath(new URL('./globals.css', import.meta.url)), 'utf8');

function cssVar(name: string): string | undefined {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  return match?.[1];
}

/** `0.10` and `.1` compare equal; whitespace and case are ignored. */
function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(^|[^\d])0\./g, '$1.')
    .replace(/(\.\d*?)0+(?=\D|$)/g, '$1')
    .replace(/\.(?=\D|$)/g, '');
}

describe('theme tokens', () => {
  it.each(Object.entries(themeColors))('colour %s matches globals.css', (name, hex) => {
    expect(cssVar(`color-${name}`)).toBe(hex);
  });

  it.each(Object.entries(logoColors))('logo colour %s matches globals.css', (name, hex) => {
    expect(cssVar(`color-logo-${name}`)).toBe(hex);
  });

  it.each(Object.entries(themeShadows))('shadow %s matches globals.css', (name, value) => {
    const css = cssVar(`shadow-${name}`);
    expect(css).toBeDefined();
    expect(normalize(css ?? '')).toBe(normalize(value));
  });

  it.each(Object.entries(themeMotion.durationMs))('motion %s matches globals.css', (name, ms) => {
    expect(cssVar(`motion-${name}`)).toBe(`${ms}ms`);
  });

  it('easing curves and press scale match globals.css', () => {
    expect(cssVar('ease-soft')).toBe(`cubic-bezier(${themeMotion.ease.join(', ')})`);
    expect(cssVar('ease-petals')).toBe(`cubic-bezier(${themeMotion.petalsEase.join(', ')})`);
    expect(cssVar('ease-spring')).toBe(`cubic-bezier(${themeMotion.springEase.join(', ')})`);
    expect(cssVar('ease-out')).toBe(`cubic-bezier(${themeMotion.outEase.join(', ')})`);
    expect(Number(cssVar('press-scale'))).toBe(themeMotion.pressScale);
  });

  it('the spring overshoots only a little (a few %), the exit is faster than the opening', () => {
    // Highest point of the cubic-bezier's y over t ∈ [0, 1].
    const [, y1, , y2] = themeMotion.springEase;
    let peak = 0;
    for (let i = 0; i <= 1000; i++) {
      const t = i / 1000;
      const y = 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3;
      peak = Math.max(peak, y);
    }
    expect(peak).toBeGreaterThan(1.02);
    expect(peak).toBeLessThan(1.1);
    expect(themeMotion.durationMs.exit).toBeLessThan(themeMotion.durationMs.spring);
    expect(themeMotion.durationMs.press).toBeLessThanOrEqual(100);
  });

  it.each(Object.entries(themeRadii))('radius %s matches globals.css', (name, px) => {
    expect(cssVar(`radius-${name}`)).toBe(`${px}px`);
  });
});
