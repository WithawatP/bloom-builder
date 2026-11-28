'use client';

import { useEffect } from 'react';

/**
 * iOS Safari only applies `:active` while a touch is down when the page listens for touchstart;
 * without it a tapped button never sinks (`pressable`, DESIGN.md §8). A passive no-op listener is
 * enough and costs nothing.
 */
export function TouchPress() {
  useEffect(() => {
    const noop = () => {};
    document.addEventListener('touchstart', noop, { passive: true });
    return () => document.removeEventListener('touchstart', noop);
  }, []);
  return null;
}
