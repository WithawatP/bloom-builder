'use client';

import { themeMotion } from '@bloom-builder/shared';
import { useEffect, useState } from 'react';

/** How long a closing pop-up still needs its content: the exit animation and a little margin. */
export const LINGER_MS = themeMotion.durationMs.exit + 80;

/**
 * `value` while it is truthy; once it turns falsy, its last truthy value for `ms` more (M5.4
 * polish). Lets a modal that is mounted only while open (`{editing && <EditModal …/>}`) stay
 * mounted, with its last content, while it animates out:
 *
 *   const shown = useLingering(renaming);
 *   {shown && <RenameModal open={renaming !== null} preset={shown} … />}
 */
export function useLingering<T>(value: T, ms: number = LINGER_MS): T {
  const [kept, setKept] = useState(value);
  // Adjusting state during render (React's pattern for "remember the last prop").
  if (value && value !== kept) setKept(value);
  useEffect(() => {
    if (value) return;
    const timer = window.setTimeout(() => setKept(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return value || kept;
}
