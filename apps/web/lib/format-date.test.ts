import { formatLongDate, formatShortDate, formatSlot } from './format-date';

describe('format-date', () => {
  it('formats delivery dates in Asia/Bangkok, per locale', () => {
    expect(formatShortDate('2026-11-22', 'en')).toEqual({ weekday: 'Sun', day: '22 Nov' });
    expect(formatShortDate('2026-11-22', 'th').day).toContain('22');
    expect(formatLongDate('2026-11-22', 'en')).toBe('Sunday, 22 November 2026');
    expect(formatLongDate('2026-11-22', 'th')).toContain('2569'); // Buddhist year
  });

  it('formats delivery slots', () => {
    expect(formatSlot('09-12')).toBe('09:00–12:00');
    expect(formatSlot('15-18')).toBe('15:00–18:00');
  });
});
