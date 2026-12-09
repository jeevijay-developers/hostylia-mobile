/**
 * Display formatters in Indian English conventions (en-IN: day-month order,
 * lakh grouping, 12-hour clock). The app is English only (owner decision
 * D-EN, 2026-12-08), so the locale is fixed. Display only: never parse these
 * strings back.
 *
 * Money stays integer paise everywhere; `money()` divides for display.
 */
import { useMemo } from "react";

import { isValidTimeZone } from "@/lib/property-time";

/** The one display locale for dates, times and numbers (D-EN). */
export const APP_LOCALE = "en-IN";
export type AppLocaleTag = typeof APP_LOCALE;

export type Formatters = {
  locale: AppLocaleTag;
  /** "8 Dec" */
  dayMonth: (value: Date | string) => string;
  /** "Mon, 8 Dec" */
  weekdayDayMonth: (value: Date | string) => string;
  /** "8 Dec 2026" */
  date: (value: Date | string) => string;
  /** "6:30 pm" */
  time: (value: Date | string) => string;
  /** "8 Dec, 6:30 pm" */
  dateTime: (value: Date | string) => string;
  /** ₹12,500 (whole rupees shown without decimals). */
  money: (paise: number | null | undefined) => string;
  /** 1,234 */
  count: (n: number) => string;
};

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * `timeZone` (optional): show instants on that zone's wall clock, e.g. the
 * property's (plan D6). Omitted or invalid → the device zone, as before.
 */
export function makeFormatters(locale: AppLocaleTag, timeZone?: string | null): Formatters {
  const zone: Intl.DateTimeFormatOptions = isValidTimeZone(timeZone) ? { timeZone } : {};
  const dayMonth = new Intl.DateTimeFormat(locale, { ...zone, day: "numeric", month: "short" });
  const weekday = new Intl.DateTimeFormat(locale, { ...zone, weekday: "short", day: "numeric", month: "short" });
  const date = new Intl.DateTimeFormat(locale, { ...zone, day: "numeric", month: "short", year: "numeric" });
  const time = new Intl.DateTimeFormat(locale, { ...zone, hour: "numeric", minute: "2-digit" });
  const dateTime = new Intl.DateTimeFormat(locale, {
    ...zone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const count = new Intl.NumberFormat(locale);
  const money = (paise: number | null | undefined) => {
    const rupees = (typeof paise === "number" ? paise : 0) / 100;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(rupees);
  };
  return {
    locale,
    dayMonth: (v) => dayMonth.format(toDate(v)),
    weekdayDayMonth: (v) => weekday.format(toDate(v)),
    date: (v) => date.format(toDate(v)),
    time: (v) => time.format(toDate(v)),
    dateTime: (v) => dateTime.format(toDate(v)),
    money,
    count: (n) => count.format(n),
  };
}

/**
 * en-IN formatters. Pass the property's timezone to show instants on the
 * property's clock.
 */
export function useFormatters(timeZone?: string | null): Formatters {
  return useMemo(() => makeFormatters(APP_LOCALE, timeZone), [timeZone]);
}
