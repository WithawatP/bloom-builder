import { describe, expect, it } from 'vitest';
import { HEAD_HEIGHT, HEAD_RADIUS } from '@/lib/builder/bouquet-layout';
import { HEAD_SCALE, HEAD_WIDTH, headExtent, headParts } from './ProceduralFlower';
import type { ProceduralVariant } from './registry';

const variants = Object.keys(HEAD_WIDTH) as ProceduralVariant[];

describe('procedural flower heads', () => {
  it.each(variants)('%s fits the head sphere (SPEC §7)', (variant) => {
    const { radius, height } = headExtent(headParts(variant, '#ffffff'));
    const scale = HEAD_SCALE[variant];
    // At most 2 × HEAD_RADIUS wide and HEAD_HEIGHT tall…
    expect(radius * scale).toBeLessThanOrEqual(HEAD_RADIUS + 1e-9);
    expect(height * scale).toBeLessThanOrEqual(HEAD_HEIGHT + 1e-9);
    // …and not tiny: at least 70% of the widest a head may be.
    expect(radius * scale).toBeGreaterThanOrEqual(0.7 * HEAD_RADIUS);
  });
});
