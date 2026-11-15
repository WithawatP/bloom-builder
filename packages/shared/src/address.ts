// Addresses embedded in users. Source: docs/SPEC.md §2 `users.addresses`, §9 /me/addresses.
import { z } from 'zod';
import { type IssueParams, objectIdSchema, phoneSchema } from './common';
import { DELIVERY_PROVINCES, isDeliveryProvince } from './constants';
import { ErrorCode } from './errors';

export const deliveryProvinceSchema = z.enum(DELIVERY_PROVINCES);

/**
 * Province in a request. Any province outside DELIVERY_PROVINCES is reported with the domain
 * code ADDRESS_PROVINCE_NOT_SERVED (not a generic VALIDATION_ERROR).
 */
export const addressProvinceInputSchema = z
  .string()
  .trim()
  .meta({ enum: [...DELIVERY_PROVINCES] })
  .transform((value, ctx) => {
    if (isDeliveryProvince(value)) return value;
    const params: IssueParams = { code: ErrorCode.ADDRESS_PROVINCE_NOT_SERVED };
    ctx.issues.push({
      code: 'custom',
      input: value,
      message: `We only deliver to ${DELIVERY_PROVINCES.join(', ')}`,
      params,
    });
    return z.NEVER;
  });

export const postcodeSchema = z
  .string()
  .trim()
  .regex(/^\d{5}$/, 'Expected a 5-digit postcode');

const addressFields = {
  label: z.string().trim().min(1).max(50),
  recipientName: z.string().trim().min(1).max(100),
  recipientPhone: phoneSchema,
  line1: z.string().trim().min(1).max(200),
  subdistrict: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  province: addressProvinceInputSchema,
  postcode: postcodeSchema,
  note: z.string().trim().max(300).optional(),
};

// ---------- responses ----------

export const addressSchema = z.object({
  id: objectIdSchema,
  label: z.string(),
  recipientName: z.string(),
  recipientPhone: z.string(),
  line1: z.string(),
  subdistrict: z.string(),
  district: z.string(),
  province: deliveryProvinceSchema,
  postcode: z.string(),
  note: z.string().nullable(),
  /** Exactly one address of a user is the default whenever the user has any. */
  isDefault: z.boolean(),
});
export type Address = z.infer<typeof addressSchema>;

/** GET /me/addresses and every address mutation return the full list (default first). */
export const addressListSchema = z.array(addressSchema);

// ---------- requests ----------

/**
 * POST /me/addresses. The first address always becomes the default;
 * `isDefault: true` makes a later one the default.
 */
export const createAddressRequestSchema = z.strictObject({
  ...addressFields,
  isDefault: z.boolean().optional(),
});
export type CreateAddressRequest = z.input<typeof createAddressRequestSchema>;

/** PATCH /me/addresses/:id — use POST /me/addresses/:id/default to change the default. */
export const updateAddressRequestSchema = z.strictObject(addressFields).partial();
export type UpdateAddressRequest = z.input<typeof updateAddressRequestSchema>;
