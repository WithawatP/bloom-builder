import { calculateBouquetPrice, MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { describe, expect, it } from 'vitest';
import { formatBaht } from '../money';
import {
  BOUQUET_ZONE,
  clampToZone,
  MIN_STEM_SPACING,
  mulberry32,
  pickStemPlacement,
} from './placement';
import { previewPrice } from './price';
import { canAddStem, countStems } from './rules';
import { tileStock } from './stock';
import type { BouquetStem } from './types';

function stem(flowerId: string, x = 0, z = 0, id = `${flowerId}-${x}-${z}`): BouquetStem {
  return {
    id,
    flowerId,
    position: { x, y: BOUQUET_ZONE.baseY, z },
    rotation: { x: 0, y: 0, z: 0 },
    scale: 1,
  };
}

const rose = { id: 'rose', sellableStock: 20, pricePerStemSatang: 4_500 };

describe('canAddStem (limits from shared constants)', () => {
  it(`allows up to MAX_STEMS_PER_BOUQUET (${MAX_STEMS_PER_BOUQUET}) stems`, () => {
    const stems = Array.from({ length: MAX_STEMS_PER_BOUQUET - 1 }, (_, i) => stem('rose', i));
    expect(canAddStem(stems, rose)).toEqual({ ok: true });
    expect(canAddStem([...stems, stem('rose', 99)], rose)).toEqual({
      ok: false,
      reason: 'bouquet_full',
    });
  });

  it('allows the same flower several times (SPEC A1)', () => {
    expect(canAddStem([stem('rose', 1), stem('rose', 2)], rose)).toEqual({ ok: true });
    expect(countStems([stem('rose', 1), stem('lily'), stem('rose', 2)], 'rose')).toBe(2);
  });

  it('blocks a sold-out flower', () => {
    expect(canAddStem([], { id: 'lily', sellableStock: 0 })).toEqual({
      ok: false,
      reason: 'sold_out',
    });
  });

  it('blocks more stems of a flower than its sellable stock', () => {
    const scarce = { id: 'peony', sellableStock: 2 };
    expect(canAddStem([stem('peony', 1)], scarce)).toEqual({ ok: true });
    expect(canAddStem([stem('peony', 1), stem('peony', 2)], scarce)).toEqual({
      ok: false,
      reason: 'not_enough_stock',
    });
  });
});

describe('tileStock (stock shown on a tile)', () => {
  it('is sold out at 0 sellable stems', () => {
    expect(tileStock({ id: 'lily', sellableStock: 0 }, 0)).toMatchObject({
      soldOut: true,
      remaining: 0,
      showRemaining: false,
    });
  });

  it('counts stems in the bouquet against the stock', () => {
    expect(tileStock(rose, 2)).toEqual({
      soldOut: false,
      inBouquet: 2,
      remaining: 18,
      showRemaining: false,
    });
  });

  it('shows "เหลือ n" once the bouquet uses every sellable stem', () => {
    expect(tileStock({ id: 'peony', sellableStock: 2 }, 2)).toMatchObject({
      remaining: 0,
      showRemaining: true,
    });
  });

  it('treats negative stock as sold out', () => {
    expect(tileStock({ id: 'x', sellableStock: -3 }, 0).soldOut).toBe(true);
  });
});

describe('previewPrice', () => {
  // The bouquet in the Figma builder frames: 5 stems, blush paper, olive ribbon = ฿390.
  const flowers = new Map(
    Object.entries({
      rosePink: { pricePerStemSatang: 4_500 },
      peony: { pricePerStemSatang: 8_000 },
      tulip: { pricePerStemSatang: 3_500 },
      daisy: { pricePerStemSatang: 2_000 },
      roseRed: { pricePerStemSatang: 5_000 },
    }),
  );
  const blush = { priceSatang: 3_500 };
  const olive = { priceSatang: 2_500 };
  const figmaStems = ['rosePink', 'peony', 'tulip', 'daisy', 'roseRed'].map((id) => stem(id));

  it('matches the Figma example (฿390) and the shared pricing function', () => {
    const preview = previewPrice({
      stems: figmaStems,
      flowersById: flowers,
      paper: blush,
      ribbon: olive,
    });
    expect(preview?.totalSatang).toBe(39_000);
    expect(preview).toEqual(
      calculateBouquetPrice({
        stemPricesSatang: [4_500, 8_000, 3_500, 2_000, 5_000],
        paperPriceSatang: 3_500,
        ribbonPriceSatang: 2_500,
        deliveryFeeSatang: 0,
      }),
    );
    expect(formatBaht(preview!.totalSatang)).toBe('฿390');
  });

  it('leaves out the delivery fee (unknown until checkout)', () => {
    const preview = previewPrice({
      stems: figmaStems,
      flowersById: flowers,
      paper: blush,
      ribbon: olive,
    });
    expect(preview?.deliverySatang).toBe(0);
  });

  it('counts a repeated flower once per stem', () => {
    const preview = previewPrice({
      stems: [stem('daisy', 1), stem('daisy', 2)],
      flowersById: flowers,
      paper: blush,
      ribbon: olive,
    });
    expect(preview?.stemsSatang).toBe(4_000);
  });

  it('is null without stems, paper, ribbon or a known flower', () => {
    expect(
      previewPrice({ stems: [], flowersById: flowers, paper: blush, ribbon: olive }),
    ).toBeNull();
    expect(
      previewPrice({ stems: figmaStems, flowersById: flowers, paper: null, ribbon: olive }),
    ).toBeNull();
    expect(
      previewPrice({ stems: [stem('gone')], flowersById: flowers, paper: blush, ribbon: olive }),
    ).toBeNull();
  });
});

describe('formatBaht', () => {
  it('formats satang without a space after ฿', () => {
    expect(formatBaht(0)).toBe('฿0');
    expect(formatBaht(3_950)).toBe('฿39.50');
    expect(formatBaht(120_000)).toBe('฿1,200');
  });
});

describe('stem placement', () => {
  const inZone = (x: number, z: number) =>
    Math.hypot(x / BOUQUET_ZONE.radiusX, z / BOUQUET_ZONE.radiusZ) <= 1 + 1e-9;

  it('is deterministic for a seed', () => {
    expect(pickStemPlacement([], mulberry32(42))).toEqual(pickStemPlacement([], mulberry32(42)));
  });

  it('lands inside the bouquet zone, within the height range', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { position } = pickStemPlacement([], mulberry32(seed));
      expect(inZone(position.x, position.z)).toBe(true);
      expect(position.y).toBeGreaterThanOrEqual(BOUQUET_ZONE.minY);
      expect(position.y).toBeLessThanOrEqual(BOUQUET_ZONE.maxY);
    }
  });

  it('keeps the minimum spacing while there is room', () => {
    const stems: BouquetStem[] = [];
    for (let i = 0; i < 4; i++) {
      const { position, rotation } = pickStemPlacement(stems, mulberry32(7 + i));
      for (const other of stems) {
        const d = Math.hypot(other.position.x - position.x, other.position.z - position.z);
        expect(d).toBeGreaterThanOrEqual(MIN_STEM_SPACING);
      }
      stems.push({ id: String(i), flowerId: 'rose', position, rotation, scale: 1 });
    }
  });

  it('still places a stem in a crowded zone (farthest candidate)', () => {
    const crowded = Array.from({ length: 30 }, (_, i) => {
      const a = (i / 30) * Math.PI * 2;
      return stem('rose', Math.cos(a) * 0.05, Math.sin(a) * 0.03, String(i));
    });
    const { position } = pickStemPlacement(crowded, mulberry32(1));
    expect(inZone(position.x, position.z)).toBe(true);
  });

  it('leans outer stems outwards', () => {
    const rng = mulberry32(3);
    const { position, rotation } = pickStemPlacement([], rng);
    // z rotation has the opposite sign of x (ignoring the small jitter) for off-centre stems.
    if (Math.abs(position.x) > 0.05) expect(Math.sign(rotation.z)).toBe(-Math.sign(position.x));
  });

  it('clampToZone pulls a dragged stem back inside', () => {
    const clamped = clampToZone({ x: 1, y: 5, z: 0 });
    expect(clamped.x).toBeCloseTo(BOUQUET_ZONE.radiusX);
    expect(clamped.y).toBe(BOUQUET_ZONE.maxY);
    expect(clampToZone({ x: 0.01, y: 0.12, z: 0.01 })).toEqual({ x: 0.01, y: 0.12, z: 0.01 });
  });
});
