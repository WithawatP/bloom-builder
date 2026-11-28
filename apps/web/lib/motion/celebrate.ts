'use client';

import { playSound } from '@/lib/sound/engine';
import { burstPetals } from './petals';

/**
 * The three moments that celebrate (M5.4): a "start arranging" button, an order placed (created by
 * the api, not just pressed), an order paid. Each plays the celebration sound (none while sound is
 * off) and a petal burst (none under reduced motion). Saving a preset is smaller on purpose:
 * petals with the flower chime, so this sound stays special.
 */
export type Celebration = 'start' | 'ordered' | 'paid';

/** localStorage key: celebrations already shown, so a reload or Back never repeats one. */
export const CELEBRATED_KEY = 'bb_celebrated';
const REMEMBERED = 50;

/** Sent on `window` for each celebration that runs (lets the e2e count them). */
export const CELEBRATE_EVENT = 'bb:celebrate';

/** Fallback when storage cannot be used: remembered for this page only. */
const shown = new Set<string>();

function remembered(): string[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(CELEBRATED_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/** True the first time `key` is claimed on this browser, false ever after. */
function claimOnce(key: string): boolean {
  if (shown.has(key)) return false;
  const list = remembered();
  if (list.includes(key)) return false;
  shown.add(key);
  try {
    window.localStorage.setItem(CELEBRATED_KEY, JSON.stringify([...list, key].slice(-REMEMBERED)));
  } catch {
    // Storage blocked: `shown` still stops a repeat on this page.
  }
  return true;
}

/**
 * Celebrates `event`. With `once`, only the first call for that key on this browser does anything
 * (e.g. `paid:<orderId>`), whatever reloads or history moves happen after it. Returns whether it ran.
 */
export function celebrate(event: Celebration, { once }: { once?: string } = {}): boolean {
  if (typeof window === 'undefined') return false;
  if (once !== undefined && !claimOnce(once)) return false;
  playSound('celebrate');
  burstPetals();
  window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT, { detail: { event } }));
  return true;
}
