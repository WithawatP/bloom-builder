'use client';

// Which hero bouquet this visit shows (M4.2). The server picks one at random (the home page is
// regenerated every few minutes) and puts its still in the HTML, so the picture is found and
// painted straight away; the visit remembers it in sessionStorage, so a reload shows the same
// bouquet even after the page was regenerated; "shuffle" moves to the next one.
import { useSyncExternalStore } from 'react';
import { HERO_STORAGE_KEY, type HeroKey, isHeroKey, nextHeroKey } from './bouquets';

/**
 * Inline script right after the still <img data-hero="<server pick>">: a visit that already has a
 * bouquet points the image at it before the first paint; a new visit keeps the server's pick.
 * Mirrors `readChoice`.
 */
export function heroChoiceScript(imageId: string): string {
  const storageKey = JSON.stringify(HERO_STORAGE_KEY);
  return `(function(){var i=document.getElementById(${JSON.stringify(imageId)});if(!i)return;var p=i.getAttribute('data-hero'),s=${storageKey},v;try{v=sessionStorage.getItem(s)}catch(e){}if(v&&v!==p&&/^[a-z-]+$/.test(v)){i.src='/hero/'+v+'.webp'}else{try{sessionStorage.setItem(s,p)}catch(e){}}})()`;
}

let memory: HeroKey | null = null;
const listeners = new Set<() => void>();

function readChoice(serverPick: HeroKey): HeroKey {
  if (memory) return memory;
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(HERO_STORAGE_KEY);
  } catch {
    // Storage blocked: keep the choice in memory for this page.
  }
  write(isHeroKey(stored) ? stored : serverPick);
  return memory!;
}

function write(key: HeroKey) {
  memory = key;
  try {
    sessionStorage.setItem(HERO_STORAGE_KEY, key);
  } catch {
    // Storage blocked: memory only.
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** The bouquet of this visit; the server's pick on the server and during hydration. */
export function useHeroChoice(serverPick: HeroKey): HeroKey {
  return useSyncExternalStore(
    subscribe,
    () => readChoice(serverPick),
    () => serverPick,
  );
}

/** "Shuffle": the next bouquet, remembered for the rest of the visit. */
export function shuffleHero(current: HeroKey): void {
  write(nextHeroKey(current));
  for (const listener of listeners) listener();
}
