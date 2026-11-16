// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DESKTOP_LAYOUT_QUERY, layoutModeFor } from './layout-mode';

describe('builder layout mode', () => {
  it.each([
    [393, 852, 'mobile'],
    [375, 812, 'mobile'],
    [767, 500, 'mobile'],
    [768, 1024, 'tablet'],
    [820, 1180, 'tablet'],
    [834, 1194, 'tablet'],
    [1032, 1376, 'tablet'],
    [1024, 1366, 'tablet'],
    [1023, 700, 'tablet'],
    [1024, 768, 'desktop'],
    [1180, 820, 'desktop'],
    [1376, 1032, 'desktop'],
    [1280, 800, 'desktop'],
  ] as const)('%i×%i → %s', (width, height, mode) => {
    expect(layoutModeFor(width, height)).toBe(mode);
  });
});

describe('desk: CSS variant', () => {
  it('uses the same media query as the JS layout mode', () => {
    const css = readFileSync(
      fileURLToPath(new URL('../../app/globals.css', import.meta.url)),
      'utf8',
    );
    expect(css).toContain(`@custom-variant desk (@media (${DESKTOP_LAYOUT_QUERY}));`);
  });
});
