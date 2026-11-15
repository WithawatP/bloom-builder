import { z } from 'zod';
import { isIsoDate } from './dates';
import type { ErrorCode } from './errors';

/** Mongo ObjectId as a 24-char hex string. */
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

/** Money: non-negative integer satang (CLAUDE.md rule 1). */
export const satangSchema = z.int().nonnegative();

/** `#rrggbb`, normalised to lowercase. */
export const colorHexSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, 'Expected a #rrggbb colour')
  .toLowerCase();

/** Calendar date `YYYY-MM-DD`, interpreted in Asia/Bangkok. */
export const isoDateSchema = z
  .string()
  .refine(isIsoDate, 'Expected a calendar date YYYY-MM-DD')
  .meta({ format: 'date', example: '2026-11-20' });

/** ISO 8601 timestamp with `Z` or an offset, e.g. `2026-11-15T08:00:00+07:00`. */
export const isoDateTimeSchema = z.iso.datetime({ offset: true });

/** `{ th, en }`, both required and non-empty. */
export const localizedTextSchema = (max: number) =>
  z.object({
    th: z.string().trim().min(1).max(max),
    en: z.string().trim().min(1).max(max),
  });

/** `{ th, en }` where either may be empty. */
export const optionalLocalizedTextSchema = (max: number) =>
  z.object({
    th: z.string().trim().max(max),
    en: z.string().trim().max(max),
  });

export interface LocalizedText {
  th: string;
  en: string;
}

/** Thai phone number, digits only: 0 followed by 8–9 digits (landline or mobile). */
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^0\d{8,9}$/, 'Expected a Thai phone number, digits only (e.g. 0812345678)');

/**
 * Field-level issue params carrying a domain error code. The api's validation pipe responds with
 * this code instead of VALIDATION_ERROR, and web forms can show the issue next to the field.
 */
export interface IssueParams {
  code: ErrorCode;
}

/** Common query flag `?x=true|false`. */
export const booleanQuerySchema = z.stringbool();
