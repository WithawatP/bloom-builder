import { describe, expect, it } from 'vitest';
import {
  addDays,
  catalogStockDate,
  isIsoDate,
  startOfBusinessDay,
  toBusinessDate,
  todayInBusinessTz,
} from './dates';

describe('dates (Asia/Bangkok)', () => {
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2026-11-15')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('2026-1-01')).toBe(false);
  });

  it('starts a business day at 00:00 +07:00', () => {
    expect(startOfBusinessDay('2026-11-15').toISOString()).toBe('2026-11-14T17:00:00.000Z');
    expect(() => startOfBusinessDay('nope')).toThrow(RangeError);
  });

  it('maps instants to the Bangkok calendar date', () => {
    expect(toBusinessDate(new Date('2026-11-14T16:59:59.999Z'))).toBe('2026-11-14');
    expect(toBusinessDate(new Date('2026-11-14T17:00:00.000Z'))).toBe('2026-11-15');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('uses tomorrow (Bangkok) as the catalog stock date', () => {
    // 23:30 in Bangkok on the 15th → today is the 15th, tomorrow the 16th.
    const now = new Date('2026-11-15T16:30:00.000Z');
    expect(todayInBusinessTz(now)).toBe('2026-11-15');
    expect(catalogStockDate(now)).toBe('2026-11-16');
  });
});
