import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Form-level error (not tied to one field). Announced immediately via role="alert". */
export function FormAlert({ message, className }: { message?: string | null; className?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className={cn(
        'flex items-start gap-2 rounded-field bg-cloud-2 px-4 py-3 text-sm text-danger',
        className,
      )}
    >
      <CircleAlert aria-hidden strokeWidth={2} className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}
