'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatBaht } from '@/lib/money';

export interface BouquetLine {
  key: string;
  label: string;
  colorHex: string;
  /** Flowers are round dots, paper and ribbon small squares. */
  shape: 'dot' | 'square';
  /** Satang; null = unknown (a flower no longer in the catalog). */
  priceSatang: number | null;
}

/** How many lines show while the list is folded. */
const FOLDED = 2;

/**
 * The bouquet's lines (flowers ×n, paper, ribbon) with prices — checkout and order pages (M4.1).
 * Folded to the first two lines plus a "show all (n) ▾" row; `fold="mobile"` folds below `lg` only
 * (the desktop checkout has room for the whole list).
 */
export function BouquetLines({
  lines,
  fold = 'always',
  className,
}: {
  lines: readonly BouquetLine[];
  fold?: 'always' | 'mobile' | 'never';
  className?: string;
}) {
  const t = useTranslations('BouquetLines');
  const [open, setOpen] = useState(false);
  const listId = useId();
  const foldable = fold !== 'never' && lines.length > FOLDED + 1;
  const folded = foldable && !open;

  return (
    <div className={cn('flex min-w-0 flex-col', className)}>
      <ul id={listId} className="flex flex-col gap-1.5 text-sm">
        {lines.map((line, i) => (
          <li
            key={line.key}
            className={cn(
              'flex min-h-6 items-baseline justify-between gap-3',
              folded && i >= FOLDED && (fold === 'mobile' ? 'max-lg:hidden' : 'hidden'),
            )}
          >
            <span className="flex min-w-0 items-center gap-2 text-ink">
              <span
                aria-hidden
                className={cn(
                  'size-3 shrink-0',
                  line.shape === 'dot' ? 'rounded-full' : 'rounded-sm',
                  // Light colours (white tulip, cream paper) still need an edge on cloud.
                  'shadow-[inset_0_0_0_1px_var(--color-line)]',
                )}
                style={{ backgroundColor: line.colorHex }}
              />
              <span className="truncate">{line.label}</span>
            </span>
            <span className="shrink-0 text-muted tabular-nums">
              {line.priceSatang === null ? '—' : formatBaht(line.priceSatang)}
            </span>
          </li>
        ))}
      </ul>
      {foldable && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            '-mx-2 mt-0.5 inline-flex min-h-11 items-center gap-1.5 self-start rounded-field px-2 text-sm font-medium text-muted transition-colors hover:text-ink',
            fold === 'mobile' && 'lg:hidden',
          )}
        >
          {open ? t('showLess') : t('showAll', { count: lines.length })}
          <ChevronDown
            aria-hidden
            strokeWidth={2}
            className={cn(
              'size-4 transition-transform duration-200 motion-reduce:transition-none',
              open && 'rotate-180',
            )}
          />
        </button>
      )}
    </div>
  );
}
