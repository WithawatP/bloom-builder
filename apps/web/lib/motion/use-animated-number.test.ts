import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAnimatedNumber } from './use-animated-number';

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: reduce,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useAnimatedNumber', () => {
  it('glides to the new value in whole steps and ends exactly on it', () => {
    mockReducedMotion(false);
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'performance'] });
    const { result, rerender } = renderHook(
      ({ target }) => useAnimatedNumber(target, { duration: 450, step: 100 }),
      { initialProps: { target: 39_000 } },
    );
    expect(result.current).toBe(39_000);
    rerender({ target: 51_000 });
    act(() => void vi.advanceTimersByTime(100));
    expect(result.current).toBeGreaterThan(39_000);
    expect(result.current).toBeLessThan(51_000);
    expect(result.current % 100).toBe(0);
    act(() => void vi.advanceTimersByTime(500));
    expect(result.current).toBe(51_000);
  });

  it('counts up from `from` on mount', () => {
    mockReducedMotion(false);
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'performance'] });
    const { result } = renderHook(() => useAnimatedNumber(1200, { duration: 900, from: 0 }));
    expect(result.current).toBe(0);
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current).toBe(1200);
  });

  it('reduced motion: shows the final value at once', () => {
    mockReducedMotion(true);
    const { result, rerender } = renderHook(
      ({ target }) => useAnimatedNumber(target, { duration: 900, from: 0 }),
      { initialProps: { target: 1200 } },
    );
    expect(result.current).toBe(1200);
    rerender({ target: 3000 });
    expect(result.current).toBe(3000);
  });
});
