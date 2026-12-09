/**
 * Staff leave review reads (web src/lib/leave.ts usePropertyLeaveRequests),
 * with the caller's JWT (RLS: can_view_attendance). Lists are paged in the
 * database. Pending is oldest first (web); decided lists are newest decision
 * first. The decision lives in mutations.ts.
 *
 * `leave_requests` is not in the realtime publication: lists refresh on focus,
 * pull to refresh and after every decision.
 */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import type { StaffLeaveRow, StaffLeaveStatus } from "./model";

export const LEAVE_PAGE_SIZE = 20;

const COLUMNS =
  "id, student_id, start_date, end_date, reason, remarks, status, reviewed_at, rejection_reason, created_at, students(full_name, admission_number)";

interface LeaveRecord {
  id: string;
  student_id: string;
  start_date: string;
  end_date: string;
  reason: string;
  remarks: string | null;
  status: string;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  students: { full_name: string; admission_number: string | null } | null;
}

function toRow(r: LeaveRecord): StaffLeaveRow {
  return {
    id: r.id,
    studentId: r.student_id,
    studentName: r.students?.full_name ?? null,
    admissionNumber: r.students?.admission_number ?? null,
    startDate: r.start_date,
    endDate: r.end_date,
    reason: r.reason,
    remarks: r.remarks,
    status: r.status,
    reviewedAt: r.reviewed_at,
    rejectionReason: r.rejection_reason,
    createdAt: r.created_at,
  };
}

interface LeavePage {
  rows: StaffLeaveRow[];
  total: number;
  nextOffset: number | null;
}

export function useStaffLeaveRequests(
  tenantId: string | null,
  propertyId: string | null,
  status: StaffLeaveStatus,
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "leave", "list", status),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: LeavePage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<LeavePage> => {
      if (!propertyId) throw new Error("propertyId is required");
      const from = pageParam;
      let query = supabase
        .from("leave_requests")
        .select(COLUMNS, { count: "exact" })
        .eq("property_id", propertyId)
        .eq("status", status);
      query =
        status === "PENDING"
          ? query.order("created_at", { ascending: true })
          : query.order("reviewed_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
      const { data, error, count } = await query.order("id").range(from, from + LEAVE_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const rows = ((data ?? []) as unknown as LeaveRecord[]).map(toRow);
      const total = count ?? 0;
      const next = from + rows.length;
      return { rows, total, nextOffset: rows.length === LEAVE_PAGE_SIZE && next < total ? next : null };
    },
  });
}

/** Pending requests of the property (tab badge, Attendance entry, admin Approvals). One head read. */
export function useLeavePendingCount(tenantId: string | null, propertyId: string | null, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "leave", "pending-count"),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<number> => {
      if (!propertyId) return 0;
      const { count, error } = await supabase
        .from("leave_requests")
        .select("id", { count: "exact", head: true })
        .eq("property_id", propertyId)
        .eq("status", "PENDING");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

/** One request of the property (a notification's `leave_request_id`). */
export function useStaffLeaveRequest(tenantId: string | null, propertyId: string | null, id: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "leave", "one", id),
    enabled: !!propertyId && !!id,
    queryFn: async (): Promise<StaffLeaveRow | null> => {
      if (!propertyId || !id) return null;
      const { data, error } = await supabase
        .from("leave_requests")
        .select(COLUMNS)
        .eq("property_id", propertyId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toRow(data as unknown as LeaveRecord) : null;
    },
  });
}
