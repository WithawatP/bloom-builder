// Stock lots (admin). Source: docs/SPEC.md §2 `stockLots`, §3, §9 /admin/flowers/:id/lots.
//
// Dates: `receivedAt` is a timestamp (it orders lots for FIFO). `expiresAt` is a calendar date in
// Asia/Bangkok = the last day the stems are still fresh enough to deliver. A lot is sellable for a
// delivery date D when expiresAt >= D (docs/SPEC.md §3).
import { z } from 'zod';
import { isoDateSchema, isoDateTimeSchema, objectIdSchema } from './common';
import { toBusinessDate } from './dates';

export const lotQuantitySchema = z.int().min(1).max(100_000);
const lotNoteSchema = z.string().trim().max(300);

// ---------- responses ----------

export const stockLotSchema = z.object({
  id: objectIdSchema,
  flowerId: objectIdSchema,
  quantityReceived: z.int(),
  quantityRemaining: z.int(),
  receivedAt: isoDateTimeSchema,
  expiresAt: isoDateSchema,
  note: z.string().nullable(),
  /** Admin who created the lot; null for seeded lots. */
  createdBy: objectIdSchema.nullable(),
  /** expiresAt is before today (Asia/Bangkok). */
  isExpired: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type StockLot = z.infer<typeof stockLotSchema>;

// ---------- requests ----------

function expiresOnOrAfterReceived(v: { receivedAt?: string; expiresAt?: string }): boolean {
  if (v.receivedAt === undefined || v.expiresAt === undefined) return true;
  return v.expiresAt >= toBusinessDate(new Date(v.receivedAt));
}
const expiryIssue = {
  message: 'expiresAt must be on or after the day the lot was received',
  path: ['expiresAt'],
};

/** POST /admin/flowers/:flowerId/lots — quantityRemaining starts at quantityReceived. */
export const createStockLotRequestSchema = z
  .strictObject({
    quantityReceived: lotQuantitySchema,
    /** Defaults to now. */
    receivedAt: isoDateTimeSchema.optional(),
    expiresAt: isoDateSchema,
    note: lotNoteSchema.optional(),
  })
  .refine(expiresOnOrAfterReceived, expiryIssue);
export type CreateStockLotRequest = z.input<typeof createStockLotRequestSchema>;

/**
 * PATCH /admin/flowers/:flowerId/lots/:lotId. Changing quantityReceived shifts quantityRemaining by
 * the same amount (stems that already left the lot stay accounted for).
 */
export const updateStockLotRequestSchema = z
  .strictObject({
    quantityReceived: lotQuantitySchema,
    receivedAt: isoDateTimeSchema,
    expiresAt: isoDateSchema,
    note: lotNoteSchema.nullable(),
  })
  .partial()
  .refine(expiresOnOrAfterReceived, expiryIssue);
export type UpdateStockLotRequest = z.input<typeof updateStockLotRequestSchema>;
