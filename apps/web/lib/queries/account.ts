'use client';

import type {
  Address,
  ChangePasswordRequest,
  CreateAddressRequest,
  UpdateAddressRequest,
  UpdateMeRequest,
  UserProfile,
} from '@bloom-builder/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authFetch } from '../auth/session';
import { sessionStore } from '../auth/session-store';
import { useSession } from '../auth/use-session';

export const accountKeys = {
  me: ['me'] as const,
  addresses: ['me', 'addresses'] as const,
};

export function useMe() {
  const { user } = useSession();
  return useQuery({
    queryKey: accountKeys.me,
    queryFn: () => authFetch<UserProfile>('/me'),
    initialData: user ?? undefined,
  });
}

export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeRequest) =>
      authFetch<UserProfile>('/me', { method: 'PATCH', json: body }),
    onSuccess: (user) => {
      queryClient.setQueryData(accountKeys.me, user);
      sessionStore.setUser(user);
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) =>
      authFetch<void>('/me/password', { method: 'PATCH', json: body }),
  });
}

export function useAddresses() {
  return useQuery({
    queryKey: accountKeys.addresses,
    queryFn: () => authFetch<Address[]>('/me/addresses'),
  });
}

/** Every address mutation returns the full list (default first) — store it as-is. */
function useAddressMutation<V>(request: (variables: V) => Promise<Address[]>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (list) => queryClient.setQueryData(accountKeys.addresses, list),
  });
}

export function useCreateAddress() {
  return useAddressMutation((body: CreateAddressRequest) =>
    authFetch<Address[]>('/me/addresses', { method: 'POST', json: body }),
  );
}

export function useUpdateAddress() {
  return useAddressMutation(({ id, body }: { id: string; body: UpdateAddressRequest }) =>
    authFetch<Address[]>(`/me/addresses/${id}`, { method: 'PATCH', json: body }),
  );
}

export function useDeleteAddress() {
  return useAddressMutation((id: string) =>
    authFetch<Address[]>(`/me/addresses/${id}`, { method: 'DELETE' }),
  );
}

export function useSetDefaultAddress() {
  return useAddressMutation((id: string) =>
    authFetch<Address[]>(`/me/addresses/${id}/default`, { method: 'POST' }),
  );
}
