import { describe, expect, it } from 'vitest';
import { coverageAt, WRAPS } from './sheets';

const deg = (d: number) => (d * Math.PI) / 180;

describe('wrap paper coverage', () => {
  it.each(['large', 'small'] as const)(
    '%s wrap: every side is covered, sheets overlapping by at least 10°',
    (size) => {
      for (let d = 0; d < 360; d += 0.5) {
        expect(coverageAt(WRAPS[size], deg(d))).toBeGreaterThanOrEqual(deg(5));
      }
    },
  );

  it('large wrap has 2–3 layered sheets with the back one tallest', () => {
    const { sheets } = WRAPS.large;
    expect(sheets.length).toBeGreaterThanOrEqual(2);
    expect(sheets.length).toBeLessThanOrEqual(3);
    const back = sheets.find((s) => s.from < Math.PI && s.to > Math.PI && s.from > 0);
    expect(back?.lift).toBe(Math.max(...sheets.map((s) => s.lift)));
    expect(new Set(sheets.map((s) => s.inset)).size).toBe(sheets.length);
  });

  it('small wrap is one sheet rolled past a full turn', () => {
    const [sheet, ...rest] = WRAPS.small.sheets;
    expect(rest).toHaveLength(0);
    expect(sheet!.to - sheet!.from).toBeGreaterThan(2 * Math.PI);
    expect(sheet!.spiral).toBeGreaterThan(0);
  });
});
