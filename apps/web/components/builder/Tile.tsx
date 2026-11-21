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
  className,
  type = 'button',
  ...rest
}: TileProps) {
  const root = useRef<HTMLDivElement>(null);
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
      // Fixed width in the mobile carousel (96px on wide screens); fills its grid column
      // (minmax) on desktop.
      className={cn(
        'flex w-[74px] shrink-0 snap-start flex-col items-center select-none md:w-24 desk:w-full',
        className,
      )}
    >
      <button
        type={type}
        disabled={state === 'disabled'}
        className={cn(
          'relative grid aspect-square w-full place-items-center rounded-tile transition-[translate,box-shadow]',
          state === 'normal' &&
            'bg-cloud float-sm hover:-translate-y-px hover:float-md active:translate-y-px active:shadow-lift',
          state === 'active' && 'bg-cloud float-picked hover:-translate-y-px active:translate-y-px',
          state === 'disabled' && 'cursor-not-allowed bg-cloud-2',
        )}
        // The picture is an <img>: no native image drag (the card has its own drag, M4.3).
        onDragStart={(event) => event.preventDefault()}
        {...rest}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-[46px] place-items-center md:size-[66px] desk:aspect-square desk:h-auto desk:w-[68%]',
            state === 'disabled' && 'opacity-[.38] grayscale',
          )}
        >
          {picture}
        </span>
        {state === 'active' && (
          <span
            aria-hidden
            className="absolute -top-2 -right-2 grid size-[26px] place-items-center rounded-full border-2 border-cloud bg-olive text-xs font-medium text-cloud"
          >
            {count !== undefined && count > 1 ? (
              count
            ) : (
              <Check strokeWidth={2.6} className="size-3.5" />
            )}
          </span>
        )}
      </button>
      <span className="mt-1.5 w-full truncate text-center text-xs text-muted">{name}</span>
      <span
        className={cn(
          'text-center text-[13px] font-medium tabular-nums',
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
