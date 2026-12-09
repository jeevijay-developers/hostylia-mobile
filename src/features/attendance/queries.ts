/**
 * Student attendance reads (web MonthlyAttendanceReport + parent attendance
 * queries.ts): the same RLS-protected reads web makes client-side.
 *
 * - `v_attendance_monthly_summary` (security_invoker, so `att_student_read`
 *   applies: own rows, `student_attendance_view`, KYC verified) — the single
 *   source of the attendance % (Late counts as present, leave and out-pass
 *   days are not counted).
 * - `attendance` rows of the month for the calendar and the day list.
 *
 * `attendance` is in the realtime publication: `useAttendanceRealtime`
 * refreshes a screen while it is open (a warden marks the day, or a leave
 * approval rewrites the days to ON_LEAVE).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId } from "react";

import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

import { attendanceKeys, isAttendanceQueryKey } from "./keys";
import { mergeSummaryRows, monthBounds, type AttendanceMonthSummary, type AttendanceRecord } from "./model";

export function useAttendanceMonthSummary(studentId: string | null | undefined, month: string) {
  const tenantId = useActiveTenantId();
  const { start } = monthBounds(month);
  return useQuery({
    queryKey: attendanceKeys.summary(tenantId, studentId, month),
    enabled: !!studentId,
    queryFn: async (): Promise<AttendanceMonthSummary | null> => {
      if (!studentId) return null;
      const { data, error } = await supabase
        .from("v_attendance_monthly_summary")
        .select("present_days, absent_days, late_days, leave_days, out_pass_days, marked_days, attendance_pct")
        .eq("student_id", studentId)
        .eq("month", start);
      if (error) throw new Error(error.message);
      return mergeSummaryRows(data ?? []);
    },
  });
}

export function useAttendanceMonthRecords(studentId: string | null | undefined, month: string) {
  const tenantId = useActiveTenantId();
  const { start, end } = monthBounds(month);
  return useQuery({
    queryKey: attendanceKeys.records(tenantId, studentId, month),
    enabled: !!studentId,
    queryFn: async (): Promise<AttendanceRecord[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("attendance")
        .select("id, attendance_date, session, status, notes")
        .eq("student_id", studentId)
        .gte("attendance_date", start)
        .lte("attendance_date", end)
        .order("attendance_date", { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/** Live refresh of one student's attendance reads while mounted. */
export function useAttendanceRealtime(studentId: string | null | undefined) {
  const qc = useQueryClient();
  const instanceId = useId();
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    void qc.invalidateQueries({ predicate: (q) => isAttendanceQueryKey(q.queryKey) });
  });
  useEffect(() => {
    if (!studentId || !isActive) return;
    const channel = supabase
      .channel(`student-attendance-${studentId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance", filter: `student_id=eq.${studentId}` },
        () => {
          void qc.invalidateQueries({ predicate: (q) => isAttendanceQueryKey(q.queryKey) });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [instanceId, isActive, qc, studentId]);
}
