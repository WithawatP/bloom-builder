'use client';

import { useSyncExternalStore } from 'react';

/** localStorage key (internal `bb_` prefix, like the other storage keys). */
export const SOUND_STORAGE_KEY = 'bb_sound';

const listeners = new Set<() => void>();
/** In-memory value when storage cannot be read or written (private mode, blocked storage). */
let memory: boolean | null = null;

function read(): boolean {
  if (memory !== null) return memory;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Sound effects are on unless the visitor turned them off (M5.4: on by default). */
export function soundEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return read();
}

export function setSoundEnabled(enabled: boolean): void {
  memory = enabled;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
    // Stored: read it back from storage from now on (other tabs may change it).
    memory = null;
  } catch {
    // Storage blocked: keep the choice for this page only.
  }
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOUND_STORAGE_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** The speaker toggle's state. The server (and hydration) render it as on. */
export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}
