// Calendar-date helpers in the business time zone (Asia/Bangkok, fixed UTC+7).
// A "date" here is an ISO calendar date string `YYYY-MM-DD` (delivery dates, lot expiry dates).

import { BUSINESS_UTC_OFFSET_MINUTES } from './constants';

const OFFSET_MS = BUSINESS_UTC_OFFSET_MINUTES * 60_000;
const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` calendar date in Asia/Bangkok. */
export type IsoDate = string;

export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

/** The instant a Bangkok calendar day starts (00:00 +07:00). */
export function startOfBusinessDay(date: IsoDate): Date {
  if (!isIsoDate(date)) throw new RangeError(`Invalid ISO date: ${date}`);
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - OFFSET_MS);
}

/** The Bangkok calendar date an instant falls on. */
export function toBusinessDate(instant: Date): IsoDate {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return toBusinessDate(new Date(startOfBusinessDay(date).getTime() + days * DAY_MS));
}

export function todayInBusinessTz(now: Date = new Date()): IsoDate {
  return toBusinessDate(now);
}

/**
 * The date the builder/catalog uses to estimate sellable stock before the customer has picked a
 * delivery date (docs/SPEC.md §3: "expiresAt >= tomorrow"). Checkout re-checks with the real date.
 */
export function catalogStockDate(now: Date = new Date()): IsoDate {
  return addDays(todayInBusinessTz(now), 1);
}
