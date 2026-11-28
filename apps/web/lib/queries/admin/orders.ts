import type {
  AdminOrder,
  AdminOrderListQuery,
  AdminOrderPage,
  Dashboard,
  RevertOrderStatusRequest,
  UpdateOrderStatusRequest,
} from '@bloom-builder/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authFetch } from '../../auth/session';
import { catalogKeys } from '../catalog';
import { orderKeys } from '../orders';
import { presetKeys } from '../presets';
import { toQueryString, adminKeys, useIsAdmin, useInvalidate } from './keys';

export function useDashboard() {
  return useQuery({
    queryKey: adminKeys.dashboard,
    queryFn: () => authFetch<Dashboard>('/admin/dashboard'),
    enabled: useIsAdmin(),
  });
}

export function useAdminOrders(query: AdminOrderListQuery) {
  return useQuery({
    queryKey: adminKeys.orderList(query),
    queryFn: () => authFetch<AdminOrderPage>(`/admin/orders${toQueryString(query)}`),
    enabled: useIsAdmin(),
    placeholderData: keepPreviousData,
  });
}

export function useAdminOrder(id: string) {
  return useQuery({
    queryKey: adminKeys.order(id),
    queryFn: () => authFetch<AdminOrder>(`/admin/orders/${id}`),
    enabled: useIsAdmin(),
  });
}

function useOrderMutation<V>(request: (variables: V) => Promise<AdminOrder>) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: request,
    onSuccess: (order) => {
      queryClient.setQueryData(adminKeys.order(order.id), order);
      invalidate(adminKeys.orders, adminKeys.dashboard, adminKeys.customers, orderKeys.all);
    },
    onError: (_error, _variables) => {
      // A 409 means someone else moved it: show the order as it is now.
      invalidate(adminKeys.orders);
    },
  });
}

export function useUpdateOrderStatus(id: string) {
  const invalidate = useInvalidate();
  const mutation = useOrderMutation((body: UpdateOrderStatusRequest) =>
    authFetch<AdminOrder>(`/admin/orders/${id}/status`, { method: 'PATCH', json: body }),
  );
  return {
    ...mutation,
    mutateAsync: async (body: UpdateOrderStatusRequest) => {
      const order = await mutation.mutateAsync(body);
      // Cancelling gives stems back.
      if (body.status === 'cancelled')
        invalidate(adminKeys.flowers, catalogKeys.all, presetKeys.all);
      return order;
    },
  };
}

/** "แก้ไขสถานะ" (M5.1): one step back with a reason. Stock is untouched. */
export function useRevertOrderStatus(id: string) {
  return useOrderMutation((body: RevertOrderStatusRequest) =>
    authFetch<AdminOrder>(`/admin/orders/${id}/revert`, { method: 'PATCH', json: body }),
  );
}

export function useMarkRefunded(id: string) {
  return useOrderMutation(() =>
    authFetch<AdminOrder>(`/admin/orders/${id}/refund`, {
      method: 'PATCH',
      json: { refundStatus: 'refunded' },
    }),
  );
}
