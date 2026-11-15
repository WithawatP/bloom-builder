'use client';

import { useSyncExternalStore } from 'react';
import { type SessionState, sessionStore } from './session-store';

/** Current session; `loading` during SSR and until the restore call on app open finishes. */
export function useSession(): SessionState {
  return useSyncExternalStore(
    sessionStore.subscribe,
    sessionStore.get,
    sessionStore.getServerSnapshot,
  );
}
