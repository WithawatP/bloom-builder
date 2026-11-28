import type {
  AdminCustomer,
  AdminCustomerListQuery,
  AdminCustomerPage,
  AdminPreset,
  AdminPresetListQuery,
  AdminPresetPage,
  CreateInviteRequest,
  DeleteCustomerResponse,
  Team,
  TeamInvite,
  UpdateCustomerRequest,
} from '@bloom-builder/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authFetch } from '../../auth/session';
import { presetKeys } from '../presets';
import { toQueryString, adminKeys, useIsAdmin, useInvalidate } from './keys';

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
