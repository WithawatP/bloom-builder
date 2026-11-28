import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

// DESIGN.md §6 forms: cloud field, 1px line border, 16px radius, 48px tall; olive border on focus
// (the olive focus ring itself is global, see globals.css). 16px text avoids iOS zoom-on-focus.
// No colour transition: only transform/opacity animate (DESIGN.md §8, M5.4 polish).
export const fieldClasses =
  'w-full rounded-field border border-line bg-cloud px-4 text-base text-ink ' +
  'placeholder:text-muted/80 ' +
  'focus-visible:border-olive aria-invalid:border-danger ' +
  'disabled:cursor-not-allowed disabled:opacity-50 read-only:bg-cloud-2';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldClasses, 'h-12', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldClasses, 'min-h-24 py-3', className)} {...rest} />;
}

export function Checkbox({
  label,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string }) {
  return (
    <label
      className={cn('inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm', className)}
    >
      <input type="checkbox" className="size-5 shrink-0 accent-olive" {...rest} />
      <span>{label}</span>
    </label>
  );
}
