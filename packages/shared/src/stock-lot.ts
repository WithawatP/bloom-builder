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

/** Why stems were written off a lot (wilted, broken…). */
export const lotAdjustmentReasonSchema = z.string().trim().min(1).max(200);

// ---------- responses ----------

export const stockLotAdjustmentSchema = z.object({
  /** Stems written off. */
  qty: z.int().positive(),
  reason: z.string(),
  at: isoDateTimeSchema,
  by: objectIdSchema.nullable(),
  byName: z.string().nullable(),
});
export type StockLotAdjustment = z.infer<typeof stockLotAdjustmentSchema>;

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
  /** That admin's name (null for seeded lots or a deleted account). */
  createdByName: z.string().nullable(),
  /** expiresAt is before today (Asia/Bangkok). */
  isExpired: z.boolean(),
  /** Not expired, and the last fresh day is within LOT_EXPIRING_SOON_DAYS of today. */
  isExpiringSoon: z.boolean(),
  /** Stems written off (Σ adjustments). */
  wastedQty: z.int().nonnegative(),
  /** Write-offs, oldest first. */
  adjustments: z.array(stockLotAdjustmentSchema),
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

/**
 * POST /admin/flowers/:flowerId/lots/:lotId/adjustments — write stems off (wilted, broken). Lowers
 * quantityRemaining only; quantityReceived stays what was delivered.
 */
export const adjustStockLotRequestSchema = z.strictObject({
  qty: lotQuantitySchema,
  reason: lotAdjustmentReasonSchema,
});
export type AdjustStockLotRequest = z.input<typeof adjustStockLotRequestSchema>;
