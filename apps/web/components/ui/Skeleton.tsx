import { cn } from '@/lib/cn';

/** Soft cloud-2 placeholder that pulses gently (DESIGN.md §6 — no spinners). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('animate-soft-pulse rounded-field bg-cloud-2', className)} />
  );
}
