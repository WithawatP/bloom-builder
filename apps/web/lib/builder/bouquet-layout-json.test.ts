// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { layoutReference } from './bouquet-layout';

const file = fileURLToPath(
  new URL('../../../../assets/blender/bouquet-layout.json', import.meta.url),
);

describe('assets/blender/bouquet-layout.json', () => {
  it('matches bouquet-layout.ts (run `pnpm layout:export` after changing the layout)', () => {
    const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
    expect(json).toEqual(layoutReference());
  });
});
