'use client';

import type {
  AdminCustomerListQuery,
  AdminOrderListQuery,
  AdminPresetListQuery,
} from '@bloom-builder/shared';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useSession } from '../../auth/use-session';

/** `?a=1&b=x` from the defined values only (stable order for query keys and URLs). */
export function toQueryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params).sort(([a], [b]) => a.localeCompare(b))) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const adminKeys = {
  all: ['admin'] as const,
  dashboard: ['admin', 'dashboard'] as const,
  orders: ['admin', 'orders'] as const,
  orderList: (q: AdminOrderListQuery) => ['admin', 'orders', 'list', q] as const,
  order: (id: string) => ['admin', 'orders', id] as const,
  flowers: ['admin', 'flowers'] as const,
  flower: (id: string) => ['admin', 'flowers', id] as const,
  lots: (flowerId: string) => ['admin', 'flowers', flowerId, 'lots'] as const,
  options: ['admin', 'options'] as const,
  customers: ['admin', 'customers'] as const,
  customerList: (q: AdminCustomerListQuery) => ['admin', 'customers', 'list', q] as const,
  customer: (id: string) => ['admin', 'customers', id] as const,
  presets: ['admin', 'presets'] as const,
  presetList: (q: AdminPresetListQuery) => ['admin', 'presets', 'list', q] as const,
  zones: ['admin', 'delivery-zones'] as const,
  team: ['admin', 'team'] as const,
};

/** Only an admin's session fetches (the layout guards too; this avoids 403 noise while it loads). */
export function useIsAdmin(): boolean {
  const { status, user } = useSession();
  return status === 'authenticated' && user?.role === 'admin';
}

export function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) => {
    for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
  };
}
