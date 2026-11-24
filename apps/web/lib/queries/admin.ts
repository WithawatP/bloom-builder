'use client';

// Back office (M5, docs/SPEC.md §8–§9): every /admin/* request. Mutations refresh what they
// change (and the shop's catalog, whose stock and options they affect).
import type {
  AdjustStockLotRequest,
  AdminCustomer,
  AdminCustomerListQuery,
  AdminCustomerPage,
  AdminFlowerRow,
  AdminOrder,
  AdminOrderListQuery,
  AdminOrderPage,
  AdminPreset,
  AdminPresetListQuery,
  AdminPresetPage,
  CreateFlowerRequest,
  CreateOptionRequest,
  CreateInviteRequest,
  CreateStockLotRequest,
  Dashboard,
  DeleteCustomerResponse,
  DeliveryZone,
  Flower,
  Option,
  OptionType,
  StockLot,
  Team,
  TeamInvite,
  UpdateCustomerRequest,
  UpdateDeliveryZoneRequest,
  UpdateFlowerRequest,
  UpdateOptionRequest,
  RevertOrderStatusRequest,
  UpdateOrderStatusRequest,
} from '@bloom-builder/shared';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { authFetch } from '../auth/session';
import { useSession } from '../auth/use-session';
import { catalogKeys } from './catalog';
import { orderKeys } from './orders';
import { presetKeys } from './presets';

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
function useIsAdmin(): boolean {
  const { status, user } = useSession();
  return status === 'authenticated' && user?.role === 'admin';
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) => {
    for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
  };
}

// ---------- dashboard ----------

export function useDashboard() {
  return useQuery({
    queryKey: adminKeys.dashboard,
    queryFn: () => authFetch<Dashboard>('/admin/dashboard'),
    enabled: useIsAdmin(),
  });
}

// ---------- orders ----------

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

// ---------- flowers & lots ----------

export function useAdminFlowers() {
  return useQuery({
    queryKey: adminKeys.flowers,
    queryFn: () => authFetch<AdminFlowerRow[]>('/admin/flowers'),
    enabled: useIsAdmin(),
  });
}

export function useAdminFlower(id: string) {
  return useQuery({
    queryKey: adminKeys.flower(id),
    queryFn: () => authFetch<Flower>(`/admin/flowers/${id}`),
    enabled: useIsAdmin(),
  });
}

export function useLots(flowerId: string) {
  return useQuery({
    queryKey: adminKeys.lots(flowerId),
    queryFn: () => authFetch<StockLot[]>(`/admin/flowers/${flowerId}/lots`),
    enabled: useIsAdmin(),
  });
}

/** Anything that changes flowers or stock: the admin tables, dashboard and the shop's catalog. */
function useCatalogMutation<V, R>(request: (variables: V) => Promise<R>) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: request,
    onSuccess: () =>
      invalidate(
        adminKeys.flowers,
        adminKeys.dashboard,
        adminKeys.presets,
        catalogKeys.all,
        presetKeys.all,
      ),
  });
}

export function useCreateFlower() {
  return useCatalogMutation((body: CreateFlowerRequest) =>
    authFetch<Flower>('/admin/flowers', { method: 'POST', json: body }),
  );
}

export function useUpdateFlower() {
  return useCatalogMutation(({ id, body }: { id: string; body: UpdateFlowerRequest }) =>
    authFetch<Flower>(`/admin/flowers/${id}`, { method: 'PATCH', json: body }),
  );
}

export function useDeleteFlower() {
  return useCatalogMutation((id: string) =>
    authFetch<void>(`/admin/flowers/${id}`, { method: 'DELETE' }),
  );
}

export function useCreateLot(flowerId: string) {
  return useCatalogMutation((body: CreateStockLotRequest) =>
    authFetch<StockLot>(`/admin/flowers/${flowerId}/lots`, { method: 'POST', json: body }),
  );
}

export function useAdjustLot(flowerId: string) {
  return useCatalogMutation(({ lotId, body }: { lotId: string; body: AdjustStockLotRequest }) =>
    authFetch<StockLot>(`/admin/flowers/${flowerId}/lots/${lotId}/adjustments`, {
      method: 'POST',
      json: body,
    }),
  );
}

export function useDeleteLot(flowerId: string) {
  return useCatalogMutation((lotId: string) =>
    authFetch<void>(`/admin/flowers/${flowerId}/lots/${lotId}`, { method: 'DELETE' }),
  );
}

// ---------- options ----------

export function useAdminOptions() {
  return useQuery({
    queryKey: adminKeys.options,
    queryFn: () => authFetch<Option[]>('/admin/options'),
    enabled: useIsAdmin(),
  });
}

function useOptionMutation<V, R>(request: (variables: V) => Promise<R>) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: request,
    onSuccess: () =>
      invalidate(adminKeys.options, adminKeys.presets, catalogKeys.all, presetKeys.all),
  });
}

export function useCreateOption() {
  return useOptionMutation((body: CreateOptionRequest) =>
    authFetch<Option>('/admin/options', { method: 'POST', json: body }),
  );
}

export function useUpdateOption() {
  return useOptionMutation(({ id, body }: { id: string; body: UpdateOptionRequest }) =>
    authFetch<Option>(`/admin/options/${id}`, { method: 'PATCH', json: body }),
  );
}

export function useDeleteOption() {
  return useOptionMutation((id: string) =>
    authFetch<void>(`/admin/options/${id}`, { method: 'DELETE' }),
  );
}

export function useReorderOptions() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: { type: OptionType; ids: string[] }) =>
      authFetch<Option[]>('/admin/options/reorder', { method: 'POST', json: body }),
    // Show the new order at once; the server answer replaces it.
    onMutate: ({ type, ids }) => {
      const previous = queryClient.getQueryData<Option[]>(adminKeys.options);
      if (previous) {
        const rank = new Map(ids.map((id, i) => [id, i]));
        queryClient.setQueryData<Option[]>(
          adminKeys.options,
          previous.map((o) =>
            o.type === type ? { ...o, sortOrder: rank.get(o.id) ?? o.sortOrder } : o,
          ),
        );
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(adminKeys.options, context.previous);
    },
    onSettled: () => invalidate(adminKeys.options, catalogKeys.all),
  });
}

// ---------- customers ----------

export function useAdminCustomers(query: AdminCustomerListQuery) {
  return useQuery({
    queryKey: adminKeys.customerList(query),
    queryFn: () => authFetch<AdminCustomerPage>(`/admin/customers${toQueryString(query)}`),
    enabled: useIsAdmin(),
    placeholderData: keepPreviousData,
  });
}

export function useAdminCustomer(id: string) {
  return useQuery({
    queryKey: adminKeys.customer(id),
    queryFn: () => authFetch<AdminCustomer>(`/admin/customers/${id}`),
    enabled: useIsAdmin(),
  });
}

export function useUpdateCustomer(id: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: UpdateCustomerRequest) =>
      authFetch<AdminCustomer>(`/admin/customers/${id}`, { method: 'PATCH', json: body }),
    onSuccess: (customer) => {
      queryClient.setQueryData(adminKeys.customer(id), customer);
      invalidate(adminKeys.customers, adminKeys.orders, adminKeys.presets);
    },
  });
}

/** Owner only (M5.2): the account and its personal data go; its orders stay. */
export function useDeleteCustomer(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () =>
      authFetch<DeleteCustomerResponse>(`/admin/customers/${id}`, { method: 'DELETE' }),
    // Not the customer's own query: refetching it would flash a 404 before the page leaves.
    onSuccess: () =>
      invalidate(
        [...adminKeys.customers, 'list'],
        adminKeys.orders,
        adminKeys.presets,
        adminKeys.dashboard,
      ),
  });
}

// ---------- presets ----------

export function useAdminPresets(query: AdminPresetListQuery) {
  return useQuery({
    queryKey: adminKeys.presetList(query),
    queryFn: () => authFetch<AdminPresetPage>(`/admin/presets${toQueryString(query)}`),
    enabled: useIsAdmin(),
    placeholderData: keepPreviousData,
  });
}

function usePresetMutation<V, R>(request: (variables: V) => Promise<R>) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: request,
    onSuccess: () => invalidate(adminKeys.presets, adminKeys.customers, presetKeys.all),
  });
}

export function useRenameAdminPreset() {
  return usePresetMutation(({ id, name }: { id: string; name: string }) =>
    authFetch<AdminPreset>(`/admin/presets/${id}`, { method: 'PATCH', json: { name } }),
  );
}

export function useDeleteAdminPreset() {
  return usePresetMutation((id: string) =>
    authFetch<void>(`/admin/presets/${id}`, { method: 'DELETE' }),
  );
}

// ---------- delivery zones ----------

export function useDeliveryZones() {
  return useQuery({
    queryKey: adminKeys.zones,
    queryFn: () => authFetch<DeliveryZone[]>('/admin/delivery-zones'),
    enabled: useIsAdmin(),
  });
}

export function useUpdateDeliveryZone() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateDeliveryZoneRequest }) =>
      authFetch<DeliveryZone>(`/admin/delivery-zones/${id}`, { method: 'PATCH', json: body }),
    onSuccess: () => invalidate(adminKeys.zones, catalogKeys.all),
  });
}

// ---------- team (M5.2) ----------

export function useTeam() {
  return useQuery({
    queryKey: adminKeys.team,
    queryFn: () => authFetch<Team>('/admin/team'),
    enabled: useIsAdmin(),
  });
}

function useTeamMutation<V, R>(request: (variables: V) => Promise<R>) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: request,
    // A removed admin is a customer again: the customers list changes too.
    onSuccess: () => invalidate(adminKeys.team, adminKeys.customers),
  });
}

export function useInviteAdmin() {
  return useTeamMutation((body: CreateInviteRequest) =>
    authFetch<TeamInvite>('/admin/team/invites', { method: 'POST', json: body }),
  );
}

export function useResendInvite() {
  return useTeamMutation((id: string) =>
    authFetch<TeamInvite>(`/admin/team/invites/${id}/resend`, { method: 'POST' }),
  );
}

export function useRevokeInvite() {
  return useTeamMutation((id: string) =>
    authFetch<void>(`/admin/team/invites/${id}`, { method: 'DELETE' }),
  );
}

export function useRemoveAdmin() {
  return useTeamMutation((id: string) =>
    authFetch<void>(`/admin/team/members/${id}`, { method: 'DELETE' }),
  );
}
