import { ChevronDown } from 'lucide-react';
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

// DESIGN.md §6 forms: cloud field, 1px line border, 16px radius, 48px tall; olive border on focus
// (the olive focus ring itself is global, see globals.css). 16px text avoids iOS zoom-on-focus.
export const fieldClasses =
  'w-full rounded-field border border-line bg-cloud px-4 text-base text-ink ' +
  'transition-[border-color,background-color] placeholder:text-muted/80 ' +
  'focus-visible:border-olive aria-invalid:border-danger ' +
  'disabled:cursor-not-allowed disabled:opacity-50 read-only:bg-cloud-2';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldClasses, 'h-12', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldClasses, 'min-h-24 py-3', className)} {...rest} />;
}

/** Native select (best on phones) dressed like the text field. */
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(fieldClasses, 'h-12 appearance-none pr-11', className)} {...rest}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        strokeWidth={1.8}
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-muted"
      />
    </div>
  );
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
