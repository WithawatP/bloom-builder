'use client';

import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { restoreSession } from '@/lib/auth/session';
import { sessionStore } from '@/lib/auth/session-store';

/**
 * Restores the session from the refresh cookie when the app opens, and drops cached user data
 * whenever the signed-in user changes (sign out here or in another tab, or a different login).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    void restoreSession();
  }, []);

  useEffect(() => {
    let status = sessionStore.get().status;
    let userId = sessionStore.get().user?.id ?? null;
    return sessionStore.subscribe(() => {
      const next = sessionStore.get();
      const nextId = next.user?.id ?? null;
      const restoring = status === 'loading';
      status = next.status;
      if (nextId === userId) return;
      userId = nextId;
      // The first answer of this page load (the session restored from the refresh cookie, or
      // none): nothing cached belongs to someone else — requests that need the user waited for it.
      if (restoring) return;
      // Reset, never remove: removing a query that a mounted page is still fetching cancels it
      // silently, and that page waits on "loading" for good (the builder after a reload). A reset
      // drops the previous user's data and fetches again for whoever is on screen.
      void queryClient.resetQueries();
    });
  }, [queryClient]);

  return children;
}
