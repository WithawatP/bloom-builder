'use client';

// /me/presets (docs/SPEC.md §9): the signed-in customer's saved bouquets, each with its state
// against today's catalog. Mutations refresh the list.
import type { CreatePresetRequest, Preset, UpdatePresetRequest } from '@bloom-builder/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authFetch } from '../auth/session';
import { useSession } from '../auth/use-session';

export const presetKeys = {
  all: ['me', 'presets'] as const,
};

export function usePresets() {
  const { status } = useSession();
  return useQuery({
    queryKey: presetKeys.all,
    queryFn: () => authFetch<Preset[]>('/me/presets'),
    enabled: status === 'authenticated',
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: presetKeys.all });
}

export function useCreatePreset() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CreatePresetRequest) =>
      authFetch<Preset>('/me/presets', { method: 'POST', json: body }),
    onSettled: refresh,
  });
}

export function useUpdatePreset() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdatePresetRequest }) =>
      authFetch<Preset>(`/me/presets/${id}`, { method: 'PATCH', json: body }),
    onSettled: refresh,
  });
}

export function useDeletePreset() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => authFetch<void>(`/me/presets/${id}`, { method: 'DELETE' }),
    onSettled: refresh,
  });
}
