import { CircleAlert } from 'lucide-react';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/**
 * Danger text with the alert icon. `field`: under a form control (13px); `form`: a message for
 * the whole form (14px).
 */
export function ErrorText({
  size = 'field',
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLParagraphElement> & { size?: 'field' | 'form' }) {
  return (
    <p
      className={cn(
        'flex items-start gap-1.5 text-danger',
        size === 'field' ? 'text-[13px]' : 'text-sm',
        className,
      )}
      {...rest}
    >
      <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}
