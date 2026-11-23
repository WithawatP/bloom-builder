'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Whether a sideways-scrolling row has more to show on the right (M4.2). Returns a callback ref for
 * the row (it may mount later, e.g. after loading) and the flag, which updates on scroll, on resize
 * and when the row's children change.
 */
export function useMoreToTheRight<T extends HTMLElement>(): [(el: T | null) => void, boolean] {
  const [el, setEl] = useState<T | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!el) return;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    // ResizeObserver also reports once right away, so there is no synchronous first call here.
    const resize = new ResizeObserver(update);
    resize.observe(el);
    const children = new MutationObserver(update);
    children.observe(el, { childList: true });
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      resize.disconnect();
      children.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [el]);
  return [setEl, more];
}

/**
 * Faded right edge with a soft arrow nudging right, over a sideways card row while more cards
 * are off-screen; it fades out at the end of the row (DESIGN.md §8). Decoration only (the row is
 * still a normal scroll area for keyboard and screen readers); no nudge under reduced motion. The
 * mobile layout only — the desktop panel is a grid.
 */
export function MoreHint({ show, className }: { show: boolean; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-y-0 right-0 flex w-14 items-center justify-end bg-linear-to-l from-cloud-2 from-20% to-transparent pr-1.5 transition-opacity duration-200 desk:hidden',
        show ? 'opacity-100' : 'opacity-0',
        className,
      )}
    >
      <ChevronRight
        strokeWidth={2}
        className="size-5 animate-nudge-x text-muted/70 motion-reduce:animate-none"
      />
    </div>
  );
}
