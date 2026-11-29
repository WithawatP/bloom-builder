// Back office (M5, docs/SPEC.md §8–§9): every /admin/* request. Mutations refresh what they
// change (and the shop's catalog, whose stock and options they affect).
export { adminKeys, toQueryString } from './keys';
export {
  useDashboard,
  useAdminOrders,
  useAdminOrder,
  useUpdateOrderStatus,
  useRevertOrderStatus,
  useMarkRefunded,
} from './orders';
export {
  useAdminFlowers,
  useAdminFlower,
  useLots,
  useCreateFlower,
  useUpdateFlower,
  useDeleteFlower,
  useCreateLot,
  useAdjustLot,
  useDeleteLot,
  useAdminOptions,
  useCreateOption,
  useUpdateOption,
  useDeleteOption,
  useReorderOptions,
  useDeliveryZones,
  useUpdateDeliveryZone,
} from './catalog';
export {
  useAdminCustomers,
  useAdminCustomer,
  useUpdateCustomer,
  useDeleteCustomer,
  useAdminPresets,
  useRenameAdminPreset,
  useDeleteAdminPreset,
  useTeam,
  useInviteAdmin,
  useResendInvite,
  useRevokeInvite,
  useRemoveAdmin,
} from './people';
