'use client';

import { useEffect, useState } from 'react';

/**
 * A loading screen still up after this long says so and offers a way out. Longer than a slow
 * phone on slow 4G takes to open the builder (≈ 8 s, M5.3 scene:time).
 */
export const LOADING_STUCK_MS = 12_000;

/** True once the component has been mounted for `ms` (a loading state that has not gone away). */
export function useTakingLong(ms: number = LOADING_STUCK_MS): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLong(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return long;
}
