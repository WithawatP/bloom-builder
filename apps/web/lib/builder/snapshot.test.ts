import { SNAPSHOT_TARGET_BYTES, SNAPSHOT_WEBP_QUALITY } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import { dataUrlBytes, encodeSnapshot } from './snapshot';

/** A data URL whose decoded payload is `bytes` long. */
const url = (type: string, bytes: number) =>
  `data:image/${type};base64,${'A'.repeat(Math.ceil(bytes / 3) * 4)}`;

/** A fake canvas: WebP size per quality, or no WebP encoder at all (PNG back). */
function canvas(webpBytes: ((quality: number) => number) | null) {
  const calls: [string, number | undefined][] = [];
  return {
    calls,
    toDataURL(type: string, quality?: number) {
      calls.push([type, quality]);
      if (type === 'image/webp' && webpBytes) return url('webp', webpBytes(quality!));
      return url('png', 500_000);
    },
  };
}

describe('encodeSnapshot', () => {
  it('uses WebP at quality 0.85 when it fits', () => {
    const c = canvas(() => 120_000);
    expect(encodeSnapshot(c)).toMatch(/^data:image\/webp;base64,/);
    expect(c.calls).toEqual([['image/webp', SNAPSHOT_WEBP_QUALITY]]);
  });

  it('lowers the quality until the file fits the target size', () => {
    const c = canvas((q) => (q > 0.7 ? SNAPSHOT_TARGET_BYTES + 50_000 : 200_000));
    const out = encodeSnapshot(c);
    expect(dataUrlBytes(out)).toBeLessThanOrEqual(SNAPSHOT_TARGET_BYTES);
    expect(c.calls.map(([, q]) => q)).toEqual([SNAPSHOT_WEBP_QUALITY, 0.75, 0.65]);
  });

  it('keeps the smallest WebP when none reaches the target', () => {
    const c = canvas(() => 600_000);
    expect(encodeSnapshot(c)).toMatch(/^data:image\/webp;base64,/);
  });

  it('falls back to PNG without a WebP encoder', () => {
    const c = canvas(null);
    expect(encodeSnapshot(c)).toMatch(/^data:image\/png;base64,/);
    expect(c.calls.at(-1)).toEqual(['image/png', undefined]);
  });
});

describe('dataUrlBytes', () => {
  it('counts decoded bytes, padding included', () => {
    expect(dataUrlBytes('data:image/png;base64,AAAA')).toBe(3);
    expect(dataUrlBytes('data:image/png;base64,AAA=')).toBe(2);
    expect(dataUrlBytes('data:image/png;base64,AA==')).toBe(1);
  });
});
