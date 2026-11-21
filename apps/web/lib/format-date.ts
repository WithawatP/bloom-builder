// Calendar dates (YYYY-MM-DD, Asia/Bangkok) and instants for display, in the page's locale.
import {
  BUSINESS_TIME_ZONE,
  type IsoDate,
  type Locale,
  startOfBusinessDay,
  toBusinessDate,
} from '@bloom-builder/shared';

const intlLocale = (locale: Locale) => (locale === 'th' ? 'th-TH' : 'en-GB');

function format(date: Date, locale: Locale, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: BUSINESS_TIME_ZONE,
    ...options,
  }).format(date);
}

/** "ศ. 22 พ.ย." / "Fri 22 Nov" — date chips. */
export function formatShortDate(date: IsoDate, locale: Locale): { weekday: string; day: string } {
  const at = startOfBusinessDay(date);
  return {
    weekday: format(at, locale, { weekday: 'short' }),
    day: format(at, locale, { day: 'numeric', month: 'short' }),
  };
}

/** "ศุกร์ 22 พ.ย." / "Fri 22 Nov" — date dropdown and the chosen delivery time. */
export function formatMediumDate(date: IsoDate, locale: Locale): string {
  return format(startOfBusinessDay(date), locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** "วันศุกร์ที่ 22 พฤศจิกายน 2569" / "Friday, 22 November 2026". */
export function formatLongDate(date: IsoDate, locale: Locale): string {
  return format(startOfBusinessDay(date), locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** "22 พ.ย. 2569 14:05" / "22 Nov 2026, 14:05" — timeline entries. */
export function formatDateTime(iso: string, locale: Locale): string {
  return format(new Date(iso), locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "09-12" → "09:00–12:00". */
export function formatSlot(slot: string): string {
  const [from, to] = slot.split('-');
  return `${from}:00–${to}:00`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type RelativeUnit =
  'now' | 'minute' | 'hour' | 'yesterday' | 'day' | 'week' | 'month' | 'year';

/**
 * How long ago `iso` was, as a unit + count for a message ("บันทึกเมื่อ 2 วันก่อน" /
 * "Saved 2 days ago"). Under a day it counts minutes/hours; from there whole calendar days in
 * Asia/Bangkok (so 23:50 last night is "yesterday", not "10 hours ago"), then weeks, months, years.
 * The wording lives in messages: Intl.RelativeTimeFormat's Thai ("เมื่อวานซืน", "…ที่ผ่านมา")
 * does not read well after "บันทึกเมื่อ".
 */
export function relativeTime(
  iso: string,
  now: Date = new Date(),
): { unit: RelativeUnit; n: number } {
  const at = new Date(iso);
  const ms = Math.max(0, now.getTime() - at.getTime());
  const days = Math.round(
    (startOfBusinessDay(toBusinessDate(now)).getTime() -
      startOfBusinessDay(toBusinessDate(at)).getTime()) /
      (24 * HOUR),
  );
  if (days <= 0) {
    if (ms < MINUTE) return { unit: 'now', n: 0 };
    if (ms < HOUR) return { unit: 'minute', n: Math.floor(ms / MINUTE) };
    return { unit: 'hour', n: Math.floor(ms / HOUR) };
  }
  if (days === 1) return { unit: 'yesterday', n: 1 };
  if (days < 7) return { unit: 'day', n: days };
  if (days < 30) return { unit: 'week', n: Math.floor(days / 7) };
  if (days < 365) return { unit: 'month', n: Math.floor(days / 30) };
  return { unit: 'year', n: Math.floor(days / 365) };
}
