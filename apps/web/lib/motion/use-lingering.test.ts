import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LINGER_MS, useLingering } from './use-lingering';

afterEach(() => {
  vi.useRealTimers();
});

describe('useLingering (M5.4 polish)', () => {
  it('follows a truthy value, and keeps the last one for LINGER_MS after it clears', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useLingering(value), {
      initialProps: { value: null as string | null },
    });
    expect(result.current).toBeNull();
    rerender({ value: 'rose' });
    expect(result.current).toBe('rose');
    rerender({ value: 'tulip' });
    expect(result.current).toBe('tulip');
    rerender({ value: null });
    // The modal is still animating out: it keeps showing the tulip.
    expect(result.current).toBe('tulip');
    act(() => {
      vi.advanceTimersByTime(LINGER_MS - 1);
    });
    expect(result.current).toBe('tulip');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBeNull();
  });

  it('a value that comes back before the time is up wins', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useLingering(value), {
      initialProps: { value: true },
    });
    rerender({ value: false });
    rerender({ value: true });
    act(() => {
      vi.advanceTimersByTime(LINGER_MS * 2);
    });
    expect(result.current).toBe(true);
  });
});
