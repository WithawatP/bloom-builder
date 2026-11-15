'use client';

import type { CatalogResponse } from '@bloom-builder/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api';

export const catalogKeys = {
  all: ['catalog'] as const,
};

/**
 * GET /catalog (public): flowers with sellable stock, papers, ribbons and delivery fees — everything
 * the builder needs in one request. Stock is an estimate for tomorrow; checkout re-checks it.
 */
export function useCatalog() {
  return useQuery({
    queryKey: catalogKeys.all,
    queryFn: () => apiFetch<CatalogResponse>('/catalog'),
    staleTime: 60_000,
  });
}
