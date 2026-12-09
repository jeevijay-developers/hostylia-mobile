/**
 * Warden direct-write mutations for mobile.
 *
 * These mirror the web's TanStack Start server functions (src/lib/operations.functions.ts)
 * but run as direct Supabase client writes that Warden RLS policies already allow.
 * No service-role key — Warden JWT is the auth context on every call.
 *
 * Gate passes, scans and visitors moved to src/features/staff/gate.
 */
import { supabase } from "@/lib/supabase";

// ── Attendance ────────────────────────────────────────────────────────────────

/**
 * Every attendance status, for display. ON_LEAVE comes only from an approved
 * leave request and OUT_PASS only from gate records (web attendance-status.ts):
 * neither is ever selectable or sent.
 */
export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "ON_LEAVE" | "OUT_PASS";

/** Statuses a staff member may save by hand (web MANUAL_ATTENDANCE_STATUSES). */
export type MarkableStatus = "PRESENT" | "ABSENT" | "LATE";

export function isMarkableStatus(value: string): value is MarkableStatus {
  return value === "PRESENT" || value === "ABSENT" || value === "LATE";
}

export interface AttendanceEntry {
  student_id: string;
  status: MarkableStatus;
  /** Required for anything other than PRESENT (web bulkAttendanceSchema). */
  notes?: string;
  /** Student's block for a block-scoped Warden; null keeps the property-wide behaviour. */
  block_id: string | null;
}

interface BulkMarkParams {
  property_id: string;
  attendance_date: string;
  session?: "DAILY" | "MORNING" | "EVENING";
  entries: AttendanceEntry[];
  tenant_id: string;
  /** auth.uid() of the marking staff member; attendance.marked_by is NOT NULL. */
  marked_by: string;
}

/** Same batch cap as web bulkMarkAttendance. */
const MARK_CHUNK = 1000;

/**
 * Port of web bulkMarkAttendance (operations.functions.ts) as a direct RLS
 * upsert. Callers send only the rows that changed. Like web, students on
 * APPROVED leave for the date are re-checked here and dropped (the DB guard
 * fn_attendance_guard_leave would otherwise reject the whole batch), and a
 * remark is required for any status other than PRESENT.
 */
export async function bulkMarkAttendance(params: BulkMarkParams) {
  const session = params.session ?? "DAILY";
  const missing = params.entries.find((e) => e.status !== "PRESENT" && !e.notes?.trim());
  if (missing) throw new Error("A remark is required for any status other than Present");
  if (params.entries.length === 0) return { inserted: 0, skipped_on_leave: 0 };

  // Approved leave for the property+date, filtered here rather than with
  // `.in("student_id", <every changed id>)`: "Mark all Present" on a large roster
  // would put hundreds of UUIDs in the GET URL and can hit gateway limits (414).
  const { data: leaveRows, error: leaveErr } = await supabase
    .from("leave_requests")
    .select("student_id")
    .eq("property_id", params.property_id)
    .eq("status", "APPROVED")
    .lte("start_date", params.attendance_date)
    .gte("end_date", params.attendance_date);
  if (leaveErr) throw new Error(leaveErr.message);
  const sentIds = new Set(params.entries.map((e) => e.student_id));
  const onLeave = new Set(
    (leaveRows ?? []).map((r) => r.student_id).filter((id) => sentIds.has(id)),
  );

  const rows = params.entries
    .filter((e) => !onLeave.has(e.student_id) && isMarkableStatus(e.status))
    .map((e) => ({
      tenant_id: params.tenant_id,
      property_id: params.property_id,
      block_id: e.block_id,
      student_id: e.student_id,
      attendance_date: params.attendance_date,
      session,
      status: e.status,
      marked_by: params.marked_by,
      source: "BULK" as const,
      notes: e.notes?.trim() || null,
    }));

  for (let i = 0; i < rows.length; i += MARK_CHUNK) {
    const { error } = await supabase
      .from("attendance")
      .upsert(rows.slice(i, i + MARK_CHUNK), { onConflict: "student_id,attendance_date,session" });
    if (error) throw new Error(error.message);
  }
  return { inserted: rows.length, skipped_on_leave: onLeave.size };
}
