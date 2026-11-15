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
    let userId = sessionStore.get().user?.id ?? null;
    return sessionStore.subscribe(() => {
      const next = sessionStore.get().user?.id ?? null;
      if (next !== userId) {
        userId = next;
        queryClient.removeQueries();
      }
    });
  }, [queryClient]);

  return children;
}
