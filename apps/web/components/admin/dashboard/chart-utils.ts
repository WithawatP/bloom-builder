'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/** Clean axis steps: 1, 2 or 5 × 10^n, about four of them (`minStep` for counts: 1). */
export function niceScale(max: number, fallbackTop: number, minStep = 0) {
  if (max <= 0) return { top: fallbackTop, step: fallbackTop / 4 };
  const raw = Math.max(max / 4, minStep);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  return { top: step * Math.ceil(max / step), step };
}

export function ticksOf({ top, step }: { top: number; step: number }): number[] {
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/**
 * The chart's drawing width in CSS pixels: charts draw in real pixels (not a scaled viewBox), so
 * axis text stays 11px on a phone as on a desktop.
 */
export function useChartWidth(initial = 640) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(240, Math.round(node.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Which day labels the x axis shows: every day for a week, first / middle / last for a month. */
export function xLabelIndexes(count: number, width: number): number[] {
  if (count <= 1) return [0];
  const last = count - 1;
  // Room for every label (≈ 52px each) on a short range; otherwise three.
  if (count <= 7 && width / count >= 52) return Array.from({ length: count }, (_, i) => i);
  return [0, Math.floor(last / 2), last];
}
