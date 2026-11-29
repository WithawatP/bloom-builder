import { cn } from '@/lib/cn';

/** First focusable element of a page: jumps keyboard users past the header to `href`. */
export function SkipLink({
  href,
  children,
  className,
}: {
  href: string;
  children: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      className={cn(
        'sr-only rounded-full bg-ink px-4 py-2 text-cloud focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50',
        className,
      )}
    >
      {children}
    </a>
  );
}
