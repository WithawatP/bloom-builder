import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'children'
> {
  /** Required: an icon-only control needs an accessible name (DESIGN.md §6). */
  'aria-label': string;
  icon: ReactNode;
  /** `md` 44px (minimum tap target), `lg` 50px (desktop tools). */
  size?: 'md' | 'lg';
  /** `cloud` floats on the page; `ghost` sits flat inside a panel or modal. */
  variant?: 'cloud' | 'ghost';
}

export function iconButtonClasses({
  size = 'md',
  variant = 'cloud',
  className,
}: Pick<IconButtonProps, 'size' | 'variant' | 'className'> = {}): string {
  return cn(
    'relative inline-flex shrink-0 items-center justify-center rounded-full text-ink',
    'pressable depth',
    'disabled:cursor-not-allowed disabled:opacity-50',
    size === 'lg' ? 'size-[50px]' : 'size-11',
    // Shadows fade on `depth` layers (M5.4 polish): cloud = sm → md on hover; ghost = a cloud-2 fill.
    variant === 'cloud'
      ? 'bg-cloud not-disabled:hover:-translate-y-px not-disabled:active:translate-y-px'
      : 'depth-ghost text-muted not-disabled:hover:text-ink not-disabled:active:translate-y-px',
    className,
  );
}

export function IconButton({
  icon,
  size,
  variant,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button type={type} className={iconButtonClasses({ size, variant, className })} {...rest}>
      <span aria-hidden className="inline-flex">
        {icon}
      </span>
    </button>
  );
}
