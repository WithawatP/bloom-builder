// Calendar dates (YYYY-MM-DD, Asia/Bangkok) and instants for display, in the page's locale.
import {
  BUSINESS_TIME_ZONE,
  type IsoDate,
  type Locale,
  startOfBusinessDay,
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
