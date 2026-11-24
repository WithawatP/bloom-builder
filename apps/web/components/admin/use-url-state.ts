'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';

/**
 * List filters live in the URL (`?status=paid&page=2`), so dashboard links arrive filtered and
 * back/forward work. `set({ status: 'paid' })` merges, drops empty values and goes back to page 1
 * unless the page itself is what changed.
 */
export function useUrlState(): [
  Record<string, string>,
  (patch: Record<string, string | number | boolean | undefined | null>) => void,
] {
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const params = Object.fromEntries(search.entries());
  const set = useCallback(
    (patch: Record<string, string | number | boolean | undefined | null>) => {
      const next = new URLSearchParams(search.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === null || value === '' || value === false)
          next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in patch)) next.delete('page');
      if (next.get('page') === '1') next.delete('page');
      const query = next.toString();
      router.replace(`${pathname}${query ? `?${query}` : ''}`, { scroll: false });
    },
    [search, pathname, router],
  );
  return [params, set];
}
