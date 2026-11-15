// Delivery fee per province (admin). Source: docs/SPEC.md §2 `deliveryZones`, §9.
import { z } from 'zod';
import { isoDateTimeSchema, objectIdSchema, satangSchema } from './common';
import { deliveryProvinceSchema } from './address';

// ---------- responses ----------

export const deliveryZoneSchema = z.object({
  id: objectIdSchema,
  province: deliveryProvinceSchema,
  feeSatang: satangSchema,
  isActive: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type DeliveryZone = z.infer<typeof deliveryZoneSchema>;

// ---------- requests ----------

/** POST /admin/delivery-zones — one zone per province. */
export const createDeliveryZoneRequestSchema = z.strictObject({
  province: deliveryProvinceSchema,
  feeSatang: satangSchema,
  isActive: z.boolean().optional(),
});
export type CreateDeliveryZoneRequest = z.input<typeof createDeliveryZoneRequestSchema>;

/** PATCH /admin/delivery-zones/:id — the province of a zone cannot change. */
export const updateDeliveryZoneRequestSchema = createDeliveryZoneRequestSchema
  .omit({ province: true })
  .partial();
export type UpdateDeliveryZoneRequest = z.input<typeof updateDeliveryZoneRequestSchema>;
