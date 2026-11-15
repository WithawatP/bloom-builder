import type { ButtonHTMLAttributes, HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type ChipDot = 'muted' | 'olive' | 'salmon' | 'sky' | 'danger';

const dotColors: Record<ChipDot, string> = {
  muted: 'bg-muted',
  olive: 'bg-olive',
  salmon: 'bg-salmon',
  sky: 'bg-sky',
  danger: 'bg-danger',
};

/** Static label chip: cloud-2 pill, optional status dot (order status, "default address"). */
export function Chip({
  dot,
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { dot?: ChipDot }) {
  return (
    <span
      className={cn(
        'inline-flex min-h-7 items-center gap-1.5 rounded-full bg-cloud-2 px-3 text-xs text-ink',
        className,
      )}
      {...rest}
    >
      {dot && <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dotColors[dot])} />}
      {children}
    </span>
  );
}

/**
 * Selectable chip classes. Selected = cloud + shadow-md + ink 500; not selected = no surface,
 * muted text (DESIGN.md §6 category rail). Also used for links with aria-current.
 */
export function chipClasses({ selected, className }: { selected: boolean; className?: string }) {
  return cn(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm',
    'transition-[translate,box-shadow,color,background-color]',
    'disabled:cursor-not-allowed disabled:opacity-50',
    selected
      ? 'bg-cloud font-medium text-ink float-md'
      : 'text-muted not-disabled:hover:bg-cloud not-disabled:hover:text-ink not-disabled:hover:float-sm not-disabled:active:translate-y-px',
    className,
  );
}

/** Toggle chip (`aria-pressed`). */
export function ChipButton({
  selected,
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={chipClasses({ selected, className })}
      {...rest}
    />
  );
}
