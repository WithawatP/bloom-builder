'use client';

// Checkout and orders (docs/SPEC.md §5, §9): POST /checkout, the order history, one order (polled
// while it waits for payment) and the mock payment buttons.
import type {
  CheckoutRequest,
  CheckoutResponse,
  Order,
  OrderSort,
  OrderSummary,
} from '@bloom-builder/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authFetch } from '../auth/session';
import { useSession } from '../auth/use-session';
import { catalogKeys } from './catalog';
import { presetKeys } from './presets';

/** How often a `pending_payment` order is polled. */
export const ORDER_POLL_MS = 2000;

export const orderKeys = {
  all: ['me', 'orders'] as const,
  list: (sort: OrderSort) => ['me', 'orders', 'list', sort] as const,
  one: (id: string) => ['me', 'orders', id] as const,
};

/** The order history, sorted by the api (GET /me/orders?sort=, M4.3). */
export function useOrders(sort: OrderSort) {
  const { status } = useSession();
  return useQuery({
    queryKey: orderKeys.list(sort),
    queryFn: () => authFetch<OrderSummary[]>(`/me/orders?sort=${sort}`),
    enabled: status === 'authenticated',
    // Keep the current list on screen while another order loads.
    placeholderData: (previous) => previous,
  });
}

/** One order; polled every ORDER_POLL_MS while it is `pending_payment`. */
export function useOrder(id: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: orderKeys.one(id),
    queryFn: () => authFetch<Order>(`/me/orders/${id}`),
    enabled: status === 'authenticated',
    refetchInterval: (query) =>
      query.state.data?.status === 'pending_payment' ? ORDER_POLL_MS : false,
  });
}

export function useCheckout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CheckoutRequest) =>
      authFetch<CheckoutResponse>('/checkout', { method: 'POST', json: body }),
    // Stock changed either way (reserved, or the 409 told us it is short).
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: presetKeys.all });
    },
  });
}

/** PAYMENT_PROVIDER=mock: settle the payment from the fake QR screen. */
export function useMockPayment(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, outcome }: { paymentId: string; outcome: 'succeed' | 'fail' }) =>
      authFetch<Order>(`/payments/mock/${paymentId}/${outcome}`, { method: 'POST' }),
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.one(orderId), order);
      void queryClient.invalidateQueries({ queryKey: orderKeys.all });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
    },
  });
}
