/**
 * Student leave reads + the request write. Web parity:
 * - list: `useMyLeaveRequests` (RLS `leave_requests_student_read`, owning
 *   student; newest 50).
 * - request: web `requestLeave` server function only forwards the student's
 *   own JWT to the SECURITY DEFINER RPC `request_leave`, so the app calls the
 *   same RPC directly (no new privileged path). The RPC re-checks ownership,
 *   past dates, the 90-day cap, the overlap rule and notifies staff + the
 *   student (LEAVE_REQUEST_SUBMITTED).
 *
 * `leave_requests` is not in the realtime publication: a decision arrives as
 * a LEAVE_REQUEST_* notification, whose realtime handler invalidates these
 * keys (src/lib/notifications.ts).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isLeaveQueryKey, leaveKeys } from "@/features/attendance/keys";
import { useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import type { LeaveRequestInput } from "@/schemas/leave";

import { LEAVE_COLUMNS, LEAVE_LIMIT, type LeaveRequest } from "./model";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidLeaveId(id: string | null | undefined): id is string {
  return !!id && UUID.test(id);
}

export function useMyLeaveRequests(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: leaveKeys.list(tenantId, studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<LeaveRequest[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("leave_requests")
        .select(LEAVE_COLUMNS)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(LEAVE_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useMyLeaveRequest(studentId: string | null | undefined, id: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const qc = useQueryClient();
  const validId = isValidLeaveId(id) ? id : null;
  return useQuery({
    queryKey: leaveKeys.detail(tenantId, studentId, validId ?? ""),
    enabled: !!studentId && !!validId,
    // Opened from the list: show the cached row at once, then refresh.
    placeholderData: () =>
      qc.getQueryData<LeaveRequest[]>(leaveKeys.list(tenantId, studentId))?.find((r) => r.id === validId),
    queryFn: async (): Promise<LeaveRequest | null> => {
      if (!studentId || !validId) return null;
      const { data, error } = await supabase
        .from("leave_requests")
        .select(LEAVE_COLUMNS)
        .eq("id", validId)
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export type LeaveWriteErrorCode =
  | "sessionExpired"
  | "noActiveStay"
  | "noAllocation"
  | "otherStay"
  | "past"
  | "tooLong"
  | "endBeforeStart"
  | "reasonShort"
  | "remarksLong"
  | "overlap";

/** A refusal the app can explain (and pin to a field where it belongs). */
export class LeaveWriteError extends Error {
  readonly code: LeaveWriteErrorCode;
  constructor(code: LeaveWriteErrorCode, message: string) {
    super(message);
    this.name = "LeaveWriteError";
    this.code = code;
  }
}

/** Maps the `request_leave` RAISE messages (English, stable) to codes. */
function toLeaveError(error: { code?: string; message: string }): Error {
  const m = error.message;
  if (error.code === "23P01" || m.includes("overlapping")) return new LeaveWriteError("overlap", m);
  if (m.includes("Not authenticated")) return new LeaveWriteError("sessionExpired", m);
  if (m.includes("active stay")) return new LeaveWriteError("noActiveStay", m);
  if (m.includes("active room allocation")) return new LeaveWriteError("noAllocation", m);
  if (m.includes("cannot start in the past")) return new LeaveWriteError("past", m);
  if (m.includes("at most 90 days")) return new LeaveWriteError("tooLong", m);
  if (m.includes("End date cannot be before")) return new LeaveWriteError("endBeforeStart", m);
  if (m.includes("Reason is required")) return new LeaveWriteError("reasonShort", m);
  if (m.includes("Remarks must be")) return new LeaveWriteError("remarksLong", m);
  return new Error(m);
}

/**
 * `request_leave` files the leave for the caller's NEWEST active student row,
 * not the workspace's. For a student enrolled in two hostels, refuse before
 * calling it when that row is not the one on screen (otherwise the request
 * would land in the other hostel). No readable row → let the RPC decide.
 */
async function assertRpcTargetsStudent(studentId: string): Promise<void> {
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new LeaveWriteError("sessionExpired", "Not authenticated");
  const { data, error } = await supabase
    .from("students")
    .select("id")
    .eq("profile_id", userId)
    .is("deleted_at", null)
    .in("status", ["ACTIVE", "NOTICE_GIVEN"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return;
  if (data.id !== studentId) throw new LeaveWriteError("otherStay", "Leave would be filed for another stay");
}

export function useRequestLeave(studentId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: LeaveRequestInput): Promise<LeaveRequest> => {
      if (!studentId) throw new LeaveWriteError("noActiveStay", "No student record");
      await assertRpcTargetsStudent(studentId);
      const { data, error } = await supabase.rpc("request_leave", {
        p_start_date: input.start_date,
        p_end_date: input.end_date,
        p_reason: input.reason,
        p_remarks: input.remarks || undefined,
      });
      if (error) throw toLeaveError(error);
      return {
        id: data.id,
        student_id: data.student_id,
        start_date: data.start_date,
        end_date: data.end_date,
        reason: data.reason,
        remarks: data.remarks,
        status: data.status,
        reviewed_at: data.reviewed_at,
        rejection_reason: data.rejection_reason,
        created_at: data.created_at,
      };
    },
    // A PENDING request never changes attendance; only the leave list refreshes.
    onSettled: () => {
      void qc.invalidateQueries({ predicate: (q) => isLeaveQueryKey(q.queryKey) });
    },
  });
}
