'use client';

// Fetches the models of flowers whose cards came into view (lib/builder/model-prefetch.ts), one
// at a time when the browser is idle, so tapping a card flies in the real model without loading
// every flower when the page opens (M6.5). Renders nothing.
import { useEffect } from 'react';
import { onWantedFlowerModel } from '@/lib/builder/model-prefetch';
import { preloadFlowerModel } from './FlowerModel';

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

export function FlowerModelPrefetch() {
  useEffect(() => {
    const win = window as IdleWindow;
    const queue: string[] = [];
    let pending: number | null = null;
    const next = () => {
      pending = null;
      const key = queue.shift();
      if (key === undefined) return;
      preloadFlowerModel(key);
      schedule();
    };
    const schedule = () => {
      if (pending !== null || queue.length === 0) return;
      pending = win.requestIdleCallback
        ? win.requestIdleCallback(next, { timeout: 3000 })
        : window.setTimeout(next, 200);
    };
    const stop = onWantedFlowerModel((key) => {
      queue.push(key);
      schedule();
    });
    return () => {
      stop();
      if (pending !== null) {
        if (win.cancelIdleCallback) win.cancelIdleCallback(pending);
        else window.clearTimeout(pending);
      }
    };
  }, []);
  return null;
}
