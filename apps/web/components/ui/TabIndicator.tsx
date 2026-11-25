'use client';

import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Layout position of `el` inside `container` (offsets: unaffected by hover/press transforms). */
function offsetWithin(el: HTMLElement, container: HTMLElement): Box | null {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== container) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent = node.offsetParent as HTMLElement | null;
    // `container` must be positioned, so the chain ends there.
    if (parent !== container && parent && !container.contains(parent)) return null;
    node = parent;
  }
  if (!node || el.offsetWidth === 0) return null;
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/**
 * A sliding "you are here" pill for a group of tabs (DESIGN.md §8, M5.4 polish). Mark each tab
 * with `data-tab={key}` (the element that carries aria-pressed / aria-current), optionally its
 * visible bubble with `data-tab-surface`; put the returned ref and `data-tabs` value on a
 * positioned container and render the indicator inside it, before the tabs. The pill moves with `translate` only; its
 * size changes at once. Until it is measured, the selected tab shows its own pill (no flash on
 * load); from then on that pill gives way to the indicator (globals.css `[data-tabs='ready']`).
 */
export function useTabIndicator<T extends HTMLElement>(
  selectedKey: string | null,
  className: string,
): [ref: RefObject<T | null>, dataTabs: 'ready' | undefined, indicator: ReactNode] {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [placed, setPlaced] = useState(false);

  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    const measure = () => {
      const tab =
        selectedKey === null
          ? null
          : ([...container.querySelectorAll<HTMLElement>('[data-tab]')].find(
              (el) => el.dataset.tab === selectedKey,
            ) ?? null);
      const surface = tab?.querySelector<HTMLElement>('[data-tab-surface]') ?? tab;
      setBox(surface ? offsetWithin(surface, container) : null);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container);
    // Web fonts change the widths of text tabs.
    void document.fonts?.ready.then(measure);
    return () => observer?.disconnect();
  }, [selectedKey]);

  // Shown in place first; it slides from the next change on.
  useLayoutEffect(() => {
    if (!box || placed) return;
    const frame = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(frame);
  }, [box, placed]);

  return [
    ref,
    placed && box ? 'ready' : undefined,
    box ? (
      <span
        aria-hidden
        data-placed={placed || undefined}
        className={cn('tab-indicator', className)}
        style={{ translate: `${box.x}px ${box.y}px`, width: box.w, height: box.h }}
      />
    ) : null,
  ];
}
