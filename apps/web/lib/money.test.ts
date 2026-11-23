import { describe, expect, it } from 'vitest';
import { bahtFromSatang, formatBaht, satangFromBaht } from './money';

describe('baht ↔ satang (admin price inputs)', () => {
  it('reads baht as integer satang', () => {
    expect(satangFromBaht('39')).toBe(3900);
    expect(satangFromBaht('39.5')).toBe(3950);
    expect(satangFromBaht('39.05')).toBe(3905);
    expect(satangFromBaht(' 1,200 ')).toBe(120000);
    expect(satangFromBaht('0')).toBe(0);
    // 0.1 + 0.2 style float drift never happens: digits are added, not multiplied.
    expect(satangFromBaht('19.99')).toBe(1999);
  });

  it('rejects anything that is not a non-negative amount with ≤ 2 decimals', () => {
    for (const bad of ['', '-1', '1.234', 'abc', '1e3', '.5'])
      expect(satangFromBaht(bad)).toBeNull();
  });

  it('writes satang back as the input value', () => {
    expect(bahtFromSatang(4000)).toBe('40');
    expect(bahtFromSatang(3950)).toBe('39.50');
    expect(bahtFromSatang(5)).toBe('0.05');
    expect(formatBaht(3950)).toBe('฿39.50');
  });
});
