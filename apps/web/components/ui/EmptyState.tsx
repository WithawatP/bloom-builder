import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { LowPolyFlower } from './LowPolyFlower';

export interface EmptyStateProps {
  /** One sentence (DESIGN.md §6). */
  message: string;
  /** Usually one secondary button or link. */
  action?: ReactNode;
  flowerColor?: string;
  className?: string;
}

export function EmptyState({ message, action, flowerColor, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-4 px-4 py-10 text-center', className)}>
      <LowPolyFlower color={flowerColor} className="size-28" />
      <p className="max-w-sm text-base text-ink">{message}</p>
      {action}
    </div>
  );
}
