// Flowers (admin). Source: docs/SPEC.md §2 `flowers`, §9 /admin/flowers.
import { z } from 'zod';
import {
  booleanQuerySchema,
  colorHexSchema,
  isoDateTimeSchema,
  localizedTextSchema,
  objectIdSchema,
  optionalLocalizedTextSchema,
  satangSchema,
} from './common';

export const flowerSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, digits and dashes');

/** e.g. `rose_red` → /models/flower_rose_red.glb */
export const modelKeySchema = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/, 'Use lowercase letters, digits and underscores');

// ---------- responses ----------

/** Admin view of a flower (includes inactive and soft-deleted ones). */
export const flowerSchema = z.object({
  id: objectIdSchema,
  slug: z.string(),
  name: localizedTextSchema(100),
  description: optionalLocalizedTextSchema(1000),
  pricePerStemSatang: satangSchema,
  colorHex: z.string(),
  modelKey: z.string(),
  thumbnailUrl: z.string().nullable(),
  isActive: z.boolean(),
  /** Soft delete marker; deleted flowers are hidden from the catalog. */
  deletedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Flower = z.infer<typeof flowerSchema>;

// ---------- requests ----------

/** POST /admin/flowers */
export const createFlowerRequestSchema = z.strictObject({
  slug: flowerSlugSchema,
  name: localizedTextSchema(100),
  description: optionalLocalizedTextSchema(1000).optional(),
  pricePerStemSatang: satangSchema,
  colorHex: colorHexSchema,
  modelKey: modelKeySchema,
  thumbnailUrl: z.url().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
});
export type CreateFlowerRequest = z.input<typeof createFlowerRequestSchema>;

/** PATCH /admin/flowers/:id */
export const updateFlowerRequestSchema = createFlowerRequestSchema.partial();
export type UpdateFlowerRequest = z.input<typeof updateFlowerRequestSchema>;

/** GET /admin/flowers?includeDeleted=true */
export const listFlowersQuerySchema = z.object({
  includeDeleted: booleanQuerySchema.optional(),
});
export type ListFlowersQuery = z.input<typeof listFlowersQuerySchema>;
