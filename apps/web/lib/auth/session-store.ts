import type { UserProfile } from '@bloom-builder/shared';

// The access token lives only in memory (never localStorage); the refresh token is an httpOnly
// cookie the web cannot read. A reload starts in `loading` until /auth/refresh answers.

export type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

export interface SessionState {
  status: SessionStatus;
  accessToken: string | null;
  user: UserProfile | null;
}

const LOADING: SessionState = { status: 'loading', accessToken: null, user: null };
const ANONYMOUS: SessionState = { status: 'anonymous', accessToken: null, user: null };

let state: SessionState = LOADING;
const listeners = new Set<() => void>();

function set(next: SessionState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const sessionStore = {
  get: (): SessionState => state,
  /** Server render and first client render: session unknown. */
  getServerSnapshot: (): SessionState => LOADING,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setSession(accessToken: string, user: UserProfile) {
    set({ status: 'authenticated', accessToken, user });
  },
  setUser(user: UserProfile) {
    if (state.status === 'authenticated') set({ ...state, user });
  },
  setAnonymous() {
    set(ANONYMOUS);
  },
  /** Tests only. */
  reset() {
    set(LOADING);
  },
};
