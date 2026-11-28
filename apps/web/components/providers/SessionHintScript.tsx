'use client';

import { useSyncExternalStore } from 'react';
import { SESSION_HINT_SCRIPT } from '@/lib/auth/session-hint';

const subscribeNever = () => () => {};

/**
 * Runs SESSION_HINT_SCRIPT before the first paint. Only in the server-rendered page: after
 * hydration (e.g. switching language re-renders the layout) it is left out, so React never
 * creates a <script> on the client. next/script's beforeInteractive runs too late (after paint).
 */
export function SessionHintScript() {
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (hydrated) return null;
  return <script dangerouslySetInnerHTML={{ __html: SESSION_HINT_SCRIPT }} />;
}
