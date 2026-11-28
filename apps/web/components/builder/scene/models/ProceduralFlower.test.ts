import { describe, expect, it } from 'vitest';
import { HEAD_HEIGHT, HEAD_RADIUS } from '@/lib/builder/bouquet-layout';
import { GENERIC_HEAD_RADIUS } from './ProceduralFlower';

describe('stand-in flower', () => {
  it('fits the head sphere (SPEC §7) and is not tiny', () => {
    expect(GENERIC_HEAD_RADIUS).toBeLessThanOrEqual(HEAD_RADIUS);
    expect(2 * GENERIC_HEAD_RADIUS).toBeLessThanOrEqual(HEAD_HEIGHT);
    expect(GENERIC_HEAD_RADIUS).toBeGreaterThanOrEqual(0.7 * HEAD_RADIUS);
  });
});
