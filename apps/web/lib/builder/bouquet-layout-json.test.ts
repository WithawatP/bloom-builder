// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HEAD_SCALE, layoutReference } from './bouquet-layout';

const file = fileURLToPath(
  new URL('../../../../assets/blender/bouquet-layout.json', import.meta.url),
);

describe('assets/blender/bouquet-layout.json', () => {
  it('matches bouquet-layout.ts (run `pnpm layout:export` after changing the layout)', () => {
    const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
    expect(json).toEqual(layoutReference());
  });

  it('carries the per-kind head scale (sunflower and lily a little bigger, nothing huge)', () => {
    expect(layoutReference().flower.headScale).toEqual(HEAD_SCALE);
    expect(HEAD_SCALE.sunflower).toBe(1.15);
    expect(HEAD_SCALE.lily).toBe(1.1);
    for (const scale of Object.values(HEAD_SCALE)) {
      expect(scale).toBeGreaterThan(0.8);
      expect(scale).toBeLessThanOrEqual(1.2);
    }
  });
});
