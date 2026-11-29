'use client';

// Which hero bouquet this visit shows (M4.2). The server picks one at random (the home page is
// regenerated every few minutes) and puts its still in the HTML, so the picture is found and
// painted straight away; the visit remembers it in sessionStorage, so a reload shows the same
// bouquet even after the page was regenerated; "shuffle" moves to the next one.
import { useSyncExternalStore } from 'react';
import { HERO_STORAGE_KEY, type HeroKey, isHeroKey, nextHeroKey } from './bouquets';

/**
 * Inline script right after the still <img data-hero="<server pick>">: a visit that already has a
 * bouquet points the image (and the desktop <source> before it, #11) at it before the first paint;
 * a new visit keeps the server's pick. Mirrors `readChoice`.
 */
export function heroChoiceScript(imageId: string): string {
  const storageKey = JSON.stringify(HERO_STORAGE_KEY);
  return `(function(){var i=document.getElementById(${JSON.stringify(imageId)});if(!i)return;var p=i.getAttribute('data-hero'),s=${storageKey},v;try{v=sessionStorage.getItem(s)}catch(e){}if(v&&v!==p&&/^[a-z-]+$/.test(v)){var w=i.parentNode&&i.parentNode.querySelector('source');if(w)w.srcset='/hero/'+v+'.wide.webp';i.src='/hero/'+v+'.webp'}else{try{sessionStorage.setItem(s,p)}catch(e){}}})()`;
}

/**
 * Inline script right after the caption naming the bouquet: gives it the visit's bouquet before
 * the first paint, as `heroChoiceScript` does for the still. Otherwise a reload paints the
 * server's pick and hydration swaps in a name of another width, shifting the row (#7).
 */
export function heroCaptionScript(captionId: string, captions: Record<HeroKey, string>): string {
  const storageKey = JSON.stringify(HERO_STORAGE_KEY);
  return `(function(){var c=document.getElementById(${JSON.stringify(captionId)}),t=${JSON.stringify(captions)},v;if(!c)return;try{v=sessionStorage.getItem(${storageKey})}catch(e){}if(v&&Object.prototype.hasOwnProperty.call(t,v))c.textContent=t[v]})()`;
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
