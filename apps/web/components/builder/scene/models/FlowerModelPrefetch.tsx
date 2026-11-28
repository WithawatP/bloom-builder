'use client';

// Fetches the models of flowers whose cards came into view (lib/builder/model-prefetch.ts), one
// at a time when the browser is idle, so tapping a card flies in the real model without loading
// every flower when the page opens (M6.5). Nothing starts before the scene's first full draw
// (lib/builder/scene-drawn.ts): fetched alongside the cloud and the wrap, they made the empty
// builder appear later (M5.3). Renders nothing.
import { useEffect } from 'react';
import { onWantedFlowerModel } from '@/lib/builder/model-prefetch';
import { whenSceneDrawn } from '@/lib/builder/scene-drawn';
import { preloadFlowerModel } from './FlowerModel';

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/** If the real cloud or wrap never shows (a model failed to load), start anyway after this. */
const START_ANYWAY_MS = 10_000;

export function FlowerModelPrefetch() {
  useEffect(() => {
    const win = window as IdleWindow;
    const queue: string[] = [];
    let pending: number | null = null;
    let started = false;
    const next = () => {
      pending = null;
      const key = queue.shift();
      if (key === undefined) return;
      preloadFlowerModel(key);
      schedule();
    };
    const schedule = () => {
      if (!started || pending !== null || queue.length === 0) return;
      pending = win.requestIdleCallback
        ? win.requestIdleCallback(next, { timeout: 3000 })
        : window.setTimeout(next, 200);
    };
    const start = () => {
      if (started) return;
      started = true;
      schedule();
    };
    const stopWaiting = whenSceneDrawn(start);
    const fallback = window.setTimeout(start, START_ANYWAY_MS);
    const stop = onWantedFlowerModel((key) => {
      queue.push(key);
      schedule();
    });
    return () => {
      stop();
      stopWaiting();
      window.clearTimeout(fallback);
      if (pending !== null) {
        if (win.cancelIdleCallback) win.cancelIdleCallback(pending);
        else window.clearTimeout(pending);
      }
    };
  }, []);
  return null;
}
