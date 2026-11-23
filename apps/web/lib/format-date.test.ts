import { describe, expect, it } from 'vitest';
import { relativeTime } from './format-date';

// 2026-11-21 10:00 in Bangkok (UTC+7).
const NOW = new Date('2026-11-21T03:00:00.000Z');
const ago = (iso: string) => relativeTime(iso, NOW);

describe('relativeTime', () => {
  it('counts seconds, minutes and hours within the same Bangkok day', () => {
    expect(ago('2026-11-21T02:59:40.000Z')).toEqual({ unit: 'now', n: 0 });
    expect(ago('2026-11-21T02:55:00.000Z')).toEqual({ unit: 'minute', n: 5 });
    // 01:00 today in Bangkok.
    expect(ago('2026-11-20T18:00:00.000Z')).toEqual({ unit: 'hour', n: 9 });
  });

  it('switches to calendar days at Bangkok midnight', () => {
    // 23:50 on the 20th in Bangkok: yesterday, though only 10 h 10 min ago.
    expect(ago('2026-11-20T16:50:00.000Z')).toEqual({ unit: 'yesterday', n: 1 });
    expect(ago('2026-11-19T05:00:00.000Z')).toEqual({ unit: 'day', n: 2 });
    expect(ago('2026-11-15T03:00:00.000Z')).toEqual({ unit: 'day', n: 6 });
  });

  it('then weeks, months and years', () => {
    expect(ago('2026-11-07T03:00:00.000Z')).toEqual({ unit: 'week', n: 2 });
    expect(ago('2026-08-01T03:00:00.000Z')).toEqual({ unit: 'month', n: 3 });
    expect(ago('2024-11-01T03:00:00.000Z')).toEqual({ unit: 'year', n: 2 });
  });

  it('treats a time slightly in the future (clock skew) as now', () => {
    expect(ago('2026-11-21T03:00:05.000Z')).toEqual({ unit: 'now', n: 0 });
  });
});
