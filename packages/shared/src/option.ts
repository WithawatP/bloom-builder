// Wrapping paper + ribbon options (admin). Source: docs/SPEC.md §2 `options`, §9 /admin/options.
// Options are never out of stock (assumption A2); admins toggle `isActive` instead.
import { z } from 'zod';
import {
  colorHexSchema,
  isoDateTimeSchema,
  localizedTextSchema,
  objectIdSchema,
  satangSchema,
} from './common';
import { OPTION_TYPES } from './constants';

export const optionTypeSchema = z.enum(OPTION_TYPES);

// ---------- responses ----------

export const optionSchema = z.object({
  id: objectIdSchema,
  type: optionTypeSchema,
  name: localizedTextSchema(100),
  colorHex: z.string(),
  priceSatang: satangSchema,
  isActive: z.boolean(),
  sortOrder: z.int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Option = z.infer<typeof optionSchema>;

// ---------- requests ----------

/** POST /admin/options */
export const createOptionRequestSchema = z.strictObject({
  type: optionTypeSchema,
  name: localizedTextSchema(100),
  colorHex: colorHexSchema,
  priceSatang: satangSchema,
  isActive: z.boolean().optional(),
  sortOrder: z.int().min(0).max(10_000).optional(),
});
export type CreateOptionRequest = z.input<typeof createOptionRequestSchema>;

/** PATCH /admin/options/:id */
export const updateOptionRequestSchema = createOptionRequestSchema.partial();
export type UpdateOptionRequest = z.input<typeof updateOptionRequestSchema>;

/** GET /admin/options?type=paper */
export const listOptionsQuerySchema = z.object({
  type: optionTypeSchema.optional(),
});
export type ListOptionsQuery = z.input<typeof listOptionsQuerySchema>;
