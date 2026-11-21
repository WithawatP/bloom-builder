import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'lg' | 'md' | 'sm';

// DESIGN.md §6. Hover lifts 1px and raises the shadow one level; press sinks 1px and lowers it.
// `not-disabled:` keeps a disabled control still; it also works on <a> styled as a button.
const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-medium select-none ' +
  'transition-[translate,box-shadow,color,background-color,opacity] ' +
  'disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none ' +
  'aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:shadow-none';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-ink text-cloud shadow-ink ' +
    'not-disabled:hover:-translate-y-px not-disabled:active:translate-y-px not-disabled:active:shadow-sm',
  secondary:
    'bg-cloud text-ink float-sm ' +
    'not-disabled:hover:-translate-y-px not-disabled:hover:float-md ' +
    'not-disabled:active:translate-y-px not-disabled:active:shadow-lift',
  ghost: 'text-muted not-disabled:hover:text-ink not-disabled:active:translate-y-px',
  danger:
    'bg-cloud text-danger float-sm ' +
    'not-disabled:hover:-translate-y-px not-disabled:hover:float-md ' +
    'not-disabled:active:translate-y-px not-disabled:active:shadow-lift',
};

const sizes: Record<ButtonSize, string> = {
  // 48px tall (DESIGN.md §6); both sizes keep the 44px minimum tap target.
  // The home page's start button (56px).
  lg: 'min-h-14 px-10 text-lg',
  md: 'min-h-12 px-6 text-base',
  sm: 'min-h-11 px-4 text-sm',
};

/** Class names for anything that should look like a button (e.g. a next-intl `<Link>`). */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  block = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
} = {}): string {
  return cn(base, variants[variant], sizes[size], block && 'w-full', className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Full width. */
  block?: boolean;
  /** Disables the button and shows a quiet pulse; the label stays for screen readers. */
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  block,
  loading = false,
  icon,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, block, className })}
      {...rest}
    >
      {loading ? <LoadingDots /> : icon}
      <span>{children}</span>
    </button>
  );
}

/** Three soft dots in the current colour — DESIGN.md bans spinners. */
function LoadingDots() {
  return (
    <span aria-hidden className="inline-flex gap-1">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 animate-pulse rounded-full bg-current"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
