import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface PanelProps extends HTMLAttributes<HTMLElement> {
  /**
   * `card` — floating cloud card, 28px corners (checkout / account groups, DESIGN.md §9).
   * `tray` — soft cloud-2 tray, 36px corners (item lists, DESIGN.md §6).
   */
  variant?: 'card' | 'tray';
  as?: 'section' | 'div' | 'article';
}

export function Panel({ variant = 'card', as: Tag = 'section', className, ...rest }: PanelProps) {
  return (
    <Tag
      className={cn(
        variant === 'card'
          ? 'rounded-card bg-cloud p-5 float-sm md:p-6'
          : 'rounded-panel bg-cloud-2 p-5 float-tray md:p-7',
        className,
      )}
      {...rest}
    />
  );
}
