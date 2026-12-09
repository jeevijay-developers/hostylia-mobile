/**
 * The property's "today" for staff modules (plan D6): the calendar day on the
 * PROPERTY's clock plus its UTC bounds, for `attendance_date = today` and
 * `timestamptz >= start and < end` filters. Never a UTC slice: between 00:00
 * and 05:30 IST that would be yesterday (web still has that bug; mobile
 * follows the DB jobs, which use the property timezone).
 *
 * `now` lets a screen that ticks (useNow) roll over at midnight.
 */
import { useQuery } from "@tanstack/react-query";

import {
  propertyDayStartIso,
  propertyToday,
  shiftDateKey,
  usePropertyTimezone,
  DEFAULT_PROPERTY_TZ,
} from "@/lib/property-time";
import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import { readAll } from "./read-all";

export interface StaffToday {
  tz: string;
  /** "YYYY-MM-DD" on the property clock. */
  today: string;
  /** UTC ISO instant of 00:00 today / tomorrow on the property clock. */
  dayStartIso: string;
  dayEndIso: string;
  /** False until the property's timezone is known (avoids a fetch with the fallback zone). */
  isReady: boolean;
}

export function useStaffToday(propertyId: string | null, now: number = Date.now()): StaffToday {
  const tzQ = usePropertyTimezone(propertyId);
  const tz = tzQ.data ?? DEFAULT_PROPERTY_TZ;
  const today = propertyToday(tz, new Date(now));
  return {
    tz,
    today,
    dayStartIso: propertyDayStartIso(today, tz),
    dayEndIso: propertyDayStartIso(shiftDateKey(today, 1), tz),
    // A failed timezone read falls back to IST rather than blocking the screen.
    isReady: !!propertyId && !tzQ.isPending,
  };
}

export interface AttendanceDayRow {
  student_id: string;
  status: string;
  marked_at: string;
}

/**
 * Every attendance row of one property day (student, status, mark time), the
 * same read as web `useAttendance(propertyId, date)` minus unused columns,
 * paged so a day above 1000 marks is never truncated.
 * Shared by the Brief KPIs and the activity feed (one key, one read).
 */
export function useAttendanceDay(
  tenantId: string | null,
  propertyId: string | null,
  date: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "attendance", "day", date),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<AttendanceDayRow[]> => {
      if (!propertyId) return [];
      // Paged: one response stops at max-rows (1000), which would under-count a big day.
      const rows = await readAll((from, to, withCount) =>
        supabase
          .from("attendance")
          .select("student_id, status, marked_at", withCount ? { count: "exact" } : undefined)
          .eq("property_id", propertyId)
          .eq("attendance_date", date)
          .order("id")
          .range(from, to),
      );
      return rows as AttendanceDayRow[];
    },
  });
}
