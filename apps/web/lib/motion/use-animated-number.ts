'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { easeSoft } from './easing';

export interface AnimatedNumberOptions {
  /** ms (a motion token). */
  duration: number;
  /** Start from this value on mount instead of showing the target at once (count-up from 0). */
  from?: number;
  /** Round every frame to a multiple of this (100 = whole baht for satang). */
  step?: number;
}

/**
 * A number that glides to `target` (display only: callers keep the real value, e.g. satang, and
 * format what this returns). Under reduced motion it is always `target` (DESIGN.md §8).
 */
export function useAnimatedNumber(target: number, options: AnimatedNumberOptions): number {
  const { duration, from, step = 1 } = options;
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(from ?? target);
  const current = useRef(from ?? target);

  useEffect(() => {
    if (reducedMotion) {
      // The hook returns `target` itself; just remember where the next glide starts.
      current.current = target;
      return;
    }
    const start = current.current;
    if (start === target) return;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / duration);
      const raw = start + (target - start) * easeSoft(progress);
      const value = progress === 1 ? target : Math.round(raw / step) * step;
      current.current = value;
      setShown(value);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, step, reducedMotion]);

  return reducedMotion ? target : shown;
}
