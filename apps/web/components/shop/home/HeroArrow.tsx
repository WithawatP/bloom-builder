'use client';

import { themeMotion } from '@bloom-builder/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ARROW_HEAD, curlyArrow, type Point } from '@/lib/hero/curly-arrow';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const bezier = (e: readonly number[]) => `cubic-bezier(${e.join(',')})`;
/** The line has drawn this much when the arrowhead appears (DESIGN.md §8 `arrow-draw`). */
const HEAD_AT = 0.86;
/** Narrower than this between the button and the bouquet: no arrow (DESIGN.md §9). */
const MIN_RUN_PX = 140;

interface Ends {
  start: Point;
  end: Point;
}

/**
 * Where the arrow runs, in `container` pixels: from just right of the button to the left of the
 * bouquet's paper, half way up the stage, where the paper is still wide. The bouquet stands in the
 * middle of the stage and fills its height (the hero camera is fitted to the height, HeroScene /
 * CameraRig `fitDistance`); there its paper reaches about a sixth of the stage height either side.
 */
function measure(container: HTMLElement, from: HTMLElement, to: HTMLElement): Ends | null {
  const box = container.getBoundingClientRect();
  const button = from.getBoundingClientRect();
  const stage = to.getBoundingClientRect();
  const start = { x: button.right + 12 - box.left, y: button.top + button.height * 0.4 - box.top };
  const end = {
    x: stage.left + stage.width / 2 - stage.height * 0.19 - box.left,
    y: stage.top + stage.height * 0.5 - box.top,
  };
  return end.x - start.x < MIN_RUN_PX ? null : { start, end };
}

/**
 * Desktop hero (#11, DESIGN.md §8–9): a hand-drawn curly arrow from "continue from this bouquet" to
 * the bouquet. It draws itself (stroke-dashoffset, `arrow-draw`), the head springs in at the end,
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
  const [ends, setEnds] = useState<Ends | null>(null);
  const line = useRef<SVGPathElement>(null);
  const head = useRef<SVGGElement>(null);
  const tip = useRef<SVGGElement>(null);
  const running = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    if (!container || !from || !to) return;
    const update = () => setEnds(measure(container, from, to));
    update();
    const observer = new ResizeObserver(update);
    for (const el of [container, from, to]) observer.observe(el);
    window.addEventListener('resize', update);
    return () => {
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
  const shown = ends !== null;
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

  if (!ends) return null;
  const arrow = curlyArrow(ends.start, ends.end);
  return (
    <svg
      aria-hidden
      data-hero-arrow
      className="pointer-events-none absolute inset-0 size-full overflow-visible text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path ref={line} d={arrow.line} pathLength={1} strokeDasharray="1 1" />
      <g transform={`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle})`}>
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
