import type {
  AdjustStockLotRequest,
  AdminFlowerRow,
  CreateFlowerRequest,
  CreateOptionRequest,
  CreateStockLotRequest,
  DeliveryZone,
  Flower,
  Option,
  OptionType,
  StockLot,
  UpdateDeliveryZoneRequest,
  UpdateFlowerRequest,
  UpdateOptionRequest,
} from '@bloom-builder/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authFetch } from '../../auth/session';
import { catalogKeys } from '../catalog';
import { presetKeys } from '../presets';
import { adminKeys, useIsAdmin, useInvalidate } from './keys';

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
