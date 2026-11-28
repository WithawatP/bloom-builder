'use client';

import { Check } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

export type TileState = 'normal' | 'active' | 'disabled';

export interface TileProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  state: TileState;
  picture: ReactNode;
  /** Name under the card (caption, muted). */
  name: string;
  /** Price or stock text under the name. */
  detail: ReactNode;
  detailTone?: 'ink' | 'muted' | 'danger';
  /** Number shown in the olive badge instead of ✓ (stems of this flower in the bouquet). */
  count?: number;
  /** Bump to shake the card twice (a drop on a full bouquet, M4.3); never under reduced motion. */
  shakeNonce?: number;
  /** Called once when the card first scrolls into view (M6.5: fetch its flower's 3D model). */
  onFirstVisible?: () => void;
}

/** The stem counter's shake (globals.css `shake`): ±4px, 200ms, twice. */
const SHAKE: Keyframe[] = [
  { transform: 'translateX(0)' },
  { transform: 'translateX(-4px)', offset: 0.25 },
  { transform: 'translateX(4px)', offset: 0.75 },
  { transform: 'translateX(0)' },
];

/**
 * Square card from DESIGN.md §6 "Flower tile", used for flowers, papers and ribbons:
 * normal = cloud + shadow-sm · active (in bouquet / selected) = shadow-md + olive ring + ✓ badge ·
 * disabled (sold out) = cloud-2, no shadow, faded picture. Name and price sit under the card.
 */
export function Tile({
  state,
  picture,
  name,
  detail,
  detailTone = 'ink',
  count,
  shakeNonce = 0,
  onFirstVisible,
  className,
  type = 'button',
  ...rest
}: TileProps) {
  const root = useRef<HTMLDivElement>(null);
  const firstVisible = useRef(onFirstVisible);
  useEffect(() => {
    firstVisible.current = onFirstVisible;
  });
  const watchVisible = onFirstVisible !== undefined;
  useEffect(() => {
    const el = root.current;
    if (!watchVisible || !el) return;
    if (typeof IntersectionObserver === 'undefined') {
      firstVisible.current?.();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        firstVisible.current?.();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [watchVisible]);
  useEffect(() => {
    if (shakeNonce === 0 || !root.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.current.animate(SHAKE, {
      duration: 200,
      iterations: 2,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  }, [shakeNonce]);
  return (
    <div
      ref={root}
      // Fixed width in the mobile carousel (64px on phones so the panel stays low, M4.4; 96px on
      // wide screens); fills its grid column (minmax) on desktop.
      className={cn(
        'flex w-16 shrink-0 snap-start flex-col items-center select-none md:w-24 desk:w-full',
        className,
      )}
    >
      <button
        type={type}
        disabled={state === 'disabled'}
        // Depth layers fade (M5.4 polish): hover raises to md; in the bouquet the olive ring and
        // md shadow fade in (data-raised); a press sinks it and it springs back.
        data-raised={state === 'active' || undefined}
        className={cn(
          'relative grid aspect-square w-full place-items-center rounded-tile',
          state !== 'disabled' &&
            'pressable depth bg-cloud hover:-translate-y-px active:translate-y-px',
          state === 'active' &&
            '[--depth-raised:var(--shadow-md),var(--shadow-lift),inset_0_0_0_2px_var(--color-olive)]',
          state === 'disabled' && 'cursor-not-allowed bg-cloud-2',
        )}
        // The picture is an <img>: no native image drag (the card has its own drag, M4.3).
        onDragStart={(event) => event.preventDefault()}
        {...rest}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-10 place-items-center md:size-[66px] desk:aspect-square desk:h-auto desk:w-[68%]',
            state === 'disabled' && 'opacity-[.38] grayscale',
          )}
        >
          {picture}
        </span>
        {state === 'active' && (
          <span
            key={count ?? 1}
            aria-hidden
            className="absolute -top-1.5 -right-1.5 grid animate-badge-pop size-[22px] place-items-center rounded-full border-2 border-cloud bg-olive text-[11px] font-medium text-cloud md:-top-2 md:-right-2 md:size-[26px] md:text-xs"
          >
            {count !== undefined && count > 1 ? (
              count
            ) : (
              <Check strokeWidth={2.6} className="size-3.5" />
            )}
          </span>
        )}
      </button>
      <span className="mt-1 w-full truncate text-center text-xs leading-[1.35] text-muted md:mt-1.5 md:leading-normal">
        {name}
      </span>
      <span
        className={cn(
          'text-center text-xs leading-[1.35] font-medium tabular-nums md:text-[13px] md:leading-normal',
          detailTone === 'ink' && 'text-ink',
          detailTone === 'muted' && 'text-muted',
          detailTone === 'danger' && 'text-danger',
        )}
      >
        {detail}
      </span>
    </div>
  );
}
