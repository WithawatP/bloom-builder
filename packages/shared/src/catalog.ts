// GET /catalog (public). Source: docs/SPEC.md §3, §9.
import { z } from 'zod';
import {
  isoDateSchema,
  localizedTextSchema,
  objectIdSchema,
  optionalLocalizedTextSchema,
} from './common';
import { deliveryProvinceSchema } from './address';

export const catalogFlowerSchema = z.object({
  id: objectIdSchema,
  slug: z.string(),
  name: localizedTextSchema(100),
  description: optionalLocalizedTextSchema(1000),
  pricePerStemSatang: z.int(),
  colorHex: z.string(),
  modelKey: z.string(),
  thumbnailUrl: z.string().nullable(),
  /** Σ quantityRemaining of lots with expiresAt >= `stockDate`. */
  sellableStock: z.int().nonnegative(),
  /** sellableStock === 0 */
  soldOut: z.boolean(),
});
export type CatalogFlower = z.infer<typeof catalogFlowerSchema>;

export const catalogOptionSchema = z.object({
  id: objectIdSchema,
  name: localizedTextSchema(100),
  colorHex: z.string(),
  priceSatang: z.int(),
});
export type CatalogOption = z.infer<typeof catalogOptionSchema>;

export const catalogDeliveryZoneSchema = z.object({
  province: deliveryProvinceSchema,
  feeSatang: z.int(),
});
export type CatalogDeliveryZone = z.infer<typeof catalogDeliveryZoneSchema>;

export const catalogResponseSchema = z.object({
  /** Active, non-deleted flowers, sold-out ones included (shown greyed out). */
  flowers: z.array(catalogFlowerSchema),
  /** Active papers, by sortOrder. */
  papers: z.array(catalogOptionSchema),
  /** Active ribbons, by sortOrder. */
  ribbons: z.array(catalogOptionSchema),
  /** Active delivery zones. */
  deliveryZones: z.array(catalogDeliveryZoneSchema),
  /**
   * Date the stock figures are computed for: tomorrow in Asia/Bangkok, because the delivery date
   * is unknown yet. Checkout re-checks stock against the real delivery date.
   */
  stockDate: isoDateSchema,
});
export type CatalogResponse = z.infer<typeof catalogResponseSchema>;
