'use client';

import { themeMotion } from '@bloom-builder/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ARROW_HEAD,
  type ArrowPlan,
  curlyArrow,
  planArrow,
  type Rect,
} from '@/lib/hero/curly-arrow';
import { heroArrowTip } from '@/lib/hero/silhouette';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const bezier = (e: readonly number[]) => `cubic-bezier(${e.join(',')})`;
/** The line has drawn this much when the arrowhead appears (DESIGN.md §8 `arrow-draw`). */
const HEAD_AT = 0.86;
/** Narrower than this between the button and the bouquet: no arrow (DESIGN.md §9). */
const MIN_RUN_PX = 140;
/** Text, buttons and chips the arrow keeps clear of, marked in Hero.tsx. */
const TEXT_SELECTOR = '[data-hero-text]';

/**
 * Where the arrow runs, in `container` pixels: from the button to just left of the bouquet's top
 * flowers (its outline in the stills, lib/hero/silhouette.ts), the loop placed clear of
 * every line of text, button and chip (each line's own box, so a short last line leaves room).
 */
function measure(container: HTMLElement, from: HTMLElement, to: HTMLElement): ArrowPlan | null {
  const box = container.getBoundingClientRect();
  const local = (r: DOMRect): Rect => ({
    left: r.left - box.left,
    top: r.top - box.top,
    right: r.right - box.left,
    bottom: r.bottom - box.top,
  });
  const button = local(from.getBoundingClientRect());
  const tip = heroArrowTip(local(to.getBoundingClientRect()));
  if (tip.x - button.right < MIN_RUN_PX) return null;
  const obstacles: Rect[] = [];
  const range = document.createRange();
  for (const el of container.querySelectorAll(TEXT_SELECTOR)) {
    range.selectNodeContents(el);
    for (const r of range.getClientRects())
      if (r.width > 0 && r.height > 0) obstacles.push(local(r));
  }
  return planArrow({ button, tip, obstacles });
}

/**
 * Desktop hero (#11, DESIGN.md §8–9): a smooth curly arrow from "continue from this bouquet" to the
 * bouquet, its shape picked from the room right of the button (a U, a loop and an S when there is
 * room; a wide arc over the lead and a loop when there is not: lib/hero/curly-arrow.ts). It draws
 * itself (stroke-dashoffset, `arrow-draw`), the head springs in at the end,
 * then the tip nudges forward now and then (`arrow-nudge`). Hovering or focusing the button draws it
 * again. It follows the button and the stage when the window changes size. Decoration only:
 * aria-hidden, no pointer events. Reduced motion: drawn, still.
 */
export function HeroArrow({
  container,
  from,
  to,
}: {
  /** Positioned box the arrow is drawn over (the hero section). */
  container: HTMLElement | null;
  from: HTMLElement | null;
  to: HTMLElement | null;
}) {
  const reducedMotion = useReducedMotion();
  const [plan, setPlan] = useState<ArrowPlan | null>(null);
  const line = useRef<SVGPathElement>(null);
  const head = useRef<SVGGElement>(null);
  const tip = useRef<SVGGElement>(null);
  const running = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    if (!container || !from || !to) return;
    let live = true;
    const update = () => {
      if (live) setPlan(measure(container, from, to));
    };
    update();
    const observer = new ResizeObserver(update);
    for (const el of [container, from, to, ...container.querySelectorAll(TEXT_SELECTOR)]) {
      observer.observe(el);
    }
    window.addEventListener('resize', update);
    // The text's lines move once the web fonts are in.
    void document.fonts.ready.then(update);
    return () => {
      live = false;
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [container, from, to]);

  const stop = useCallback(() => {
    for (const animation of running.current) animation.cancel();
    running.current = [];
  }, []);

  const draw = useCallback(() => {
    stop();
    const path = line.current;
    const headEl = head.current;
    const tipEl = tip.current;
    if (!path || !headEl || !tipEl || reducedMotion) return;
    const { 'arrow-draw': drawMs, 'arrow-nudge': nudgeMs, spring } = themeMotion.durationMs;
    running.current = [
      path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: drawMs,
        easing: bezier(themeMotion.outEase),
        fill: 'both',
      }),
      headEl.animate(
        [
          { opacity: 0, transform: 'scale(0.6)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        {
          duration: spring,
          delay: drawMs * HEAD_AT,
          easing: bezier(themeMotion.springEase),
          fill: 'both',
        },
      ),
      // Forward a few pixels and back, then still for the rest of the beat.
      tipEl.animate(
        [
          { transform: 'translateX(0)' },
          { transform: `translateX(${themeMotion.arrowNudgePx}px)`, offset: 0.12 },
          { transform: 'translateX(0)', offset: 0.26 },
          { transform: 'translateX(0)' },
        ],
        {
          duration: nudgeMs,
          delay: drawMs + spring,
          easing: bezier(themeMotion.ease),
          iterations: Infinity,
        },
      ),
    ];
  }, [reducedMotion, stop]);

  // Drawn as soon as it has a place (before the first paint of it, so it never flashes whole).
  const shown = plan !== null;
  useLayoutEffect(() => {
    if (!shown) return;
    draw();
    return stop;
  }, [shown, draw, stop]);

  useEffect(() => {
    if (!from) return;
    from.addEventListener('pointerenter', draw);
    from.addEventListener('focus', draw);
    return () => {
      from.removeEventListener('pointerenter', draw);
      from.removeEventListener('focus', draw);
    };
  }, [from, draw]);

  if (!plan) return null;
  const arrow = curlyArrow(plan);
  return (
    <svg
      aria-hidden
      data-hero-arrow={plan.shape}
      className="pointer-events-none absolute inset-0 size-full overflow-visible text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path ref={line} d={arrow.line} pathLength={1} strokeDasharray="1 1" />
      <g
        transform={`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle}) scale(${arrow.headScale})`}
      >
        <g ref={head}>
          <g ref={tip}>
            <path d={ARROW_HEAD[0]} />
            <path d={ARROW_HEAD[1]} />
          </g>
        </g>
      </g>
    </svg>
  );
}
