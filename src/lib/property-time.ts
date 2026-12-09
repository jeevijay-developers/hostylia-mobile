/**
 * Property-local dates (plan D6). Attendance days, "today" filters and mess
 * dates are calendar days in the PROPERTY's timezone (`properties.timezone`,
 * default Asia/Kolkata), never UTC: `new Date().toISOString().slice(0, 10)` is
 * the previous day between 00:00 and 05:30 IST.
 *
 * Mirrors web `localDateInTimezone` / `usePropertyTimezone` (src/lib/ops.ts)
 * and the IST formatting in src/lib/ist.ts.
 *
 * Hermes ships Intl with timeZone support on both platforms; if a zone is
 * unknown (or formatToParts is unavailable) we fall back to IST, which is a
 * fixed UTC+05:30 with no daylight saving.
 */
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

export const DEFAULT_PROPERTY_TZ = "Asia/Kolkata";
const IST_OFFSET_MINUTES = 330;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

type DateInput = Date | string | number;

function toDate(value: DateInput): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function resolveZone(tz: string | null | undefined): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_PROPERTY_TZ;
}

function istDateKey(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" of an instant on the property's wall clock. */
export function propertyDateKey(value: DateInput, tz?: string | null): string {
  const d = toDate(value);
  if (!d) return "";
  const zone = resolveZone(tz);
  try {
    const parts: Record<string, string> = {};
    for (const part of new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d)) {
      parts[part.type] = part.value;
    }
    const key = `${parts.year}-${parts.month}-${parts.day}`;
    if (DATE_KEY.test(key)) return key;
  } catch {
    // fall through to the fixed IST offset
  }
  return istDateKey(d);
}

/** Today's calendar date ("YYYY-MM-DD") in the property's timezone. */
export function propertyToday(tz?: string | null, now: Date = new Date()): string {
  return propertyDateKey(now, tz);
}

/** Minutes the zone's wall clock is ahead of UTC at instant `d` (IST fallback). */
function zoneOffsetMinutes(d: Date, zone: string): number {
  try {
    const parts: Record<string, string> = {};
    for (const part of new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d)) {
      parts[part.type] = part.value;
    }
    const wall = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
    );
    const minutes = Math.round((wall - Math.floor(d.getTime() / 60_000) * 60_000) / 60_000);
    if (Number.isFinite(minutes)) return minutes;
  } catch {
    // fall through
  }
  return IST_OFFSET_MINUTES;
}

/**
 * UTC ISO instant of 00:00 on `key` in the property's timezone — use for
 * `gte(timestamptz, …)` filters ("since the start of the property's today").
 */
export function propertyDayStartIso(key: string, tz?: string | null): string {
  const zone = resolveZone(tz);
  const utcMidnight = new Date(`${key}T00:00:00Z`);
  if (Number.isNaN(utcMidnight.getTime())) return `${key}T00:00:00+05:30`;
  const offset = zoneOffsetMinutes(utcMidnight, zone);
  return new Date(utcMidnight.getTime() - offset * 60_000).toISOString();
}

/**
 * Device-local pickers (`DateTimeField`) show and return wall-clock fields in
 * the DEVICE zone. To let staff pick a time on the PROPERTY's clock (web
 * composes notices in IST), the instant is shifted so its device-local fields
 * read the property's wall clock, and shifted back after picking. On a device
 * set to the property zone both are identity.
 */
export function toPropertyWallClock(instant: DateInput, tz?: string | null): Date {
  const d = toDate(instant) ?? new Date();
  const zone = resolveZone(tz);
  const shift = zoneOffsetMinutes(d, zone) + d.getTimezoneOffset();
  return new Date(d.getTime() + shift * 60_000);
}

/** The real instant (ms) whose property wall clock equals `wall`'s device-local fields. */
export function fromPropertyWallClock(wall: Date, tz?: string | null): number {
  const zone = resolveZone(tz);
  // First guess with the offsets at `wall`, then correct once for a zone or
  // device offset change (DST) between the guess and the result.
  let ms = wall.getTime() - (zoneOffsetMinutes(wall, zone) + wall.getTimezoneOffset()) * 60_000;
  const guess = new Date(ms);
  ms = wall.getTime() - (zoneOffsetMinutes(guess, zone) + guess.getTimezoneOffset()) * 60_000;
  return ms;
}

/** Calendar arithmetic on a "YYYY-MM-DD" key (no timezone involved). */
export function shiftDateKey(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return key;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Formats an instant (timestamptz) on the property's wall clock, e.g.
 * `formatInProperty(row.created_at, tz, { day: "2-digit", month: "short" })`.
 * Pass a bare "YYYY-MM-DD" key to format a calendar date (read as that day,
 * not as UTC midnight shifted into the zone).
 */
export function formatInProperty(
  value: DateInput | null | undefined,
  tz?: string | null,
  options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" },
  locale = "en-IN",
): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string" && DATE_KEY.test(value)) {
    const d = new Date(`${value}T12:00:00Z`);
    try {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(d);
    } catch {
      return value;
    }
  }
  const d = toDate(value);
  if (!d) return "";
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: resolveZone(tz) }).format(d);
  } catch {
    return new Intl.DateTimeFormat(locale, options).format(
      new Date(d.getTime() + (IST_OFFSET_MINUTES + d.getTimezoneOffset()) * 60_000),
    );
  }
}

/** The property's configured timezone (falls back to Asia/Kolkata). */
export function usePropertyTimezone(propertyId: string | null | undefined) {
  return useQuery({
    queryKey: ["property-timezone", propertyId],
    enabled: !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string> => {
      if (!propertyId) return DEFAULT_PROPERTY_TZ;
      const { data, error } = await supabase
        .from("properties")
        .select("timezone")
        .eq("id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return resolveZone(data?.timezone);
    },
  });
}

/**
 * `{ tz, today }` for a property. `today` is recomputed on every render, so a
 * screen that re-renders after midnight picks up the new day (no module-level
 * constants). Until the timezone loads it assumes Asia/Kolkata.
 */
export function usePropertyToday(propertyId: string | null | undefined) {
  const tzQ = usePropertyTimezone(propertyId);
  const tz = tzQ.data ?? DEFAULT_PROPERTY_TZ;
  return { tz, today: propertyToday(tz), isLoading: tzQ.isLoading };
}
