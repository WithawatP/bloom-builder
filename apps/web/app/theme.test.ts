// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { themeColors, themeMotion, themeRadii, themeShadows } from '@bloom-builder/shared';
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
    expect(Number(cssVar('press-scale'))).toBe(themeMotion.pressScale);
  });

  it.each(Object.entries(themeRadii))('radius %s matches globals.css', (name, px) => {
    expect(cssVar(`radius-${name}`)).toBe(`${px}px`);
  });
});
