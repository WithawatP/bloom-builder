import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_FEE_SATANG, MAX_STEMS_PER_BOUQUET } from './constants';
import { calculateBouquetPrice, PricingError, type BouquetPriceInput } from './pricing';

const base: BouquetPriceInput = {
  stemPricesSatang: [4_500, 6_000],
  paperPriceSatang: 3_000,
  ribbonPriceSatang: 2_000,
  deliveryFeeSatang: 8_000,
};

describe('calculateBouquetPrice', () => {
  it('sums stems, paper, ribbon, arrangement fee and delivery', () => {
    expect(calculateBouquetPrice(base)).toEqual({
      stemsSatang: 10_500,
      paperSatang: 3_000,
      ribbonSatang: 2_000,
      arrangementSatang: ARRANGEMENT_FEE_SATANG,
      deliverySatang: 8_000,
      totalSatang: 10_500 + 3_000 + 2_000 + ARRANGEMENT_FEE_SATANG + 8_000,
    });
  });

  it('counts repeated stems of the same flower individually', () => {
    const result = calculateBouquetPrice({ ...base, stemPricesSatang: [5_000, 5_000, 5_000] });
    expect(result.stemsSatang).toBe(15_000);
  });

  it('always charges the arrangement fee from constants', () => {
    const result = calculateBouquetPrice({
      stemPricesSatang: [0],
      paperPriceSatang: 0,
      ribbonPriceSatang: 0,
      deliveryFeeSatang: 0,
    });
    expect(result.arrangementSatang).toBe(ARRANGEMENT_FEE_SATANG);
    expect(result.totalSatang).toBe(ARRANGEMENT_FEE_SATANG);
  });

  it(`accepts exactly ${MAX_STEMS_PER_BOUQUET} stems`, () => {
    const stems = Array.from({ length: MAX_STEMS_PER_BOUQUET }, () => 1_000);
    expect(calculateBouquetPrice({ ...base, stemPricesSatang: stems }).stemsSatang).toBe(
      MAX_STEMS_PER_BOUQUET * 1_000,
    );
  });

  it(`rejects more than ${MAX_STEMS_PER_BOUQUET} stems`, () => {
    const stems = Array.from({ length: MAX_STEMS_PER_BOUQUET + 1 }, () => 1_000);
    expect(() => calculateBouquetPrice({ ...base, stemPricesSatang: stems })).toThrow(PricingError);
  });

  it('rejects an empty bouquet', () => {
    expect(() => calculateBouquetPrice({ ...base, stemPricesSatang: [] })).toThrow(PricingError);
  });

  it.each([
    ['fractional stem price', { stemPricesSatang: [100.5] }],
    ['negative stem price', { stemPricesSatang: [-1] }],
    ['NaN paper price', { paperPriceSatang: Number.NaN }],
    ['fractional ribbon price', { ribbonPriceSatang: 0.1 }],
    ['negative delivery fee', { deliveryFeeSatang: -100 }],
    ['infinite delivery fee', { deliveryFeeSatang: Number.POSITIVE_INFINITY }],
  ])('rejects %s', (_label, override) => {
    expect(() => calculateBouquetPrice({ ...base, ...override })).toThrow(PricingError);
  });

  it('rejects totals beyond the safe integer range', () => {
    expect(() =>
      calculateBouquetPrice({ ...base, stemPricesSatang: [Number.MAX_SAFE_INTEGER, 1] }),
    ).toThrow(PricingError);
  });

  it('returns integers only', () => {
    const result = calculateBouquetPrice(base);
    for (const value of Object.values(result)) {
      expect(Number.isInteger(value)).toBe(true);
    }
  });
});
