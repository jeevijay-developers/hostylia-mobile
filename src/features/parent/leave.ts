/**
 * Parent leave visibility (Parent+ extra, contract B15): the SELECTED linked
 * child's leave requests, read-only.
 *
 * - RLS `leave_requests_parent_read` (B15): a live guardian link
 *   (`unlinked_at is null`, link + guardian `portal_access_enabled`, guardian
 *   not deleted) with `can_view_attendance`, all statuses. Parents never write.
 * - Every read is filtered by the child's tenant AND `student_id` (never the
 *   property, never a name), and keyed `[tenantId, studentId, "leave", …]`
 *   (`leaveKeys`), so the child switch drops it and LEAVE_REQUEST_*
 *   notifications refresh it (`isLeaveQueryKey`).
 * - Callers pass `null` while B15 is not deployed or the flag is off: no
 *   request is made (contract §5.2: the Leave item is hidden).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleX, Clock } from "lucide-react-native";

import type { TimelineStep } from "@/design";
import { leaveKeys } from "@/features/attendance/keys";
import { LEAVE_COLUMNS, LEAVE_LIMIT, type LeaveRequest } from "@/features/leave/model";
import { isValidLeaveId } from "@/features/leave/queries";
import type { ParentChild } from "@/lib/parent";
import { supabase } from "@/lib/supabase";

type LeaveChild = Pick<ParentChild, "tenant_id" | "student_id">;

/** The child's newest 50 leave requests (web `useMyLeaveRequests` bound), newest first. */
export function useChildLeaveRequests(child: LeaveChild | null) {
  const tenantId = child?.tenant_id ?? null;
  const studentId = child?.student_id ?? null;
  return useQuery({
    queryKey: leaveKeys.list(tenantId, studentId),
    enabled: !!tenantId && !!studentId,
    staleTime: 30_000,
    queryFn: async (): Promise<LeaveRequest[]> => {
      if (!tenantId || !studentId) return [];
      const { data, error } = await supabase
        .from("leave_requests")
        .select(LEAVE_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(LEAVE_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * One leave request of the child (`?id=`). `null` = not found for THIS child
 * (bad id, another child's, or not readable): the screen says so instead of
 * guessing. Shows the cached list row at once, then refreshes.
 */
export function useChildLeaveRequest(child: LeaveChild | null, id: string | null | undefined) {
  const qc = useQueryClient();
  const tenantId = child?.tenant_id ?? null;
  const studentId = child?.student_id ?? null;
  const validId = isValidLeaveId(id) ? id : null;
  return useQuery({
    queryKey: leaveKeys.detail(tenantId, studentId, validId ?? "-"),
    enabled: !!tenantId && !!studentId && !!validId,
    placeholderData: () =>
      qc.getQueryData<LeaveRequest[]>(leaveKeys.list(tenantId, studentId))?.find((r) => r.id === validId),
    queryFn: async (): Promise<LeaveRequest | null> => {
      if (!tenantId || !studentId || !validId) return null;
      const { data, error } = await supabase
        .from("leave_requests")
        .select(LEAVE_COLUMNS)
        .eq("id", validId)
        .eq("tenant_id", tenantId)
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** PENDING / APPROVED / REJECTED → the parent wording key under `parentLeave.status.*`. */
export function parentLeaveStatusKey(status: string): "PENDING" | "APPROVED" | "REJECTED" {
  return status === "APPROVED" || status === "REJECTED" ? status : "PENDING";
}

/**
 * Where the request stands for a parent: requested by the child → the warden
 * reviews → approved / not approved. Same shape as the student timeline, in
 * third-person wording (`parentLeave.timeline.*`).
 */
export function parentLeaveTimeline(
  row: LeaveRequest,
  name: string,
  t: (key: string, options?: Record<string, unknown>) => string,
  formatInstant: (iso: string) => string,
): TimelineStep[] {
  const requested: TimelineStep = {
    key: "requested",
    title: t("parentLeave.timeline.requested", { name }),
    detail: formatInstant(row.created_at),
    state: "done",
  };
  if (row.status === "APPROVED") {
    return [
      requested,
      {
        key: "approved",
        title: t("parentLeave.timeline.approved"),
        detail: row.reviewed_at ? formatInstant(row.reviewed_at) : undefined,
        state: "done",
        tone: "success",
        icon: CircleCheck,
      },
    ];
  }
  if (row.status === "REJECTED") {
    return [
      requested,
      {
        key: "rejected",
        title: t("parentLeave.timeline.rejected"),
        detail: [row.reviewed_at ? formatInstant(row.reviewed_at) : null, row.rejection_reason]
          .filter((v): v is string => Boolean(v))
          .join(" · "),
        state: "failed",
        tone: "danger",
        icon: CircleX,
      },
    ];
  }
  return [
    requested,
    {
      key: "review",
      title: t("parentLeave.timeline.review"),
      detail: t("parentLeave.timeline.reviewHint"),
      state: "current",
      icon: Clock,
    },
    { key: "decision", title: t("parentLeave.timeline.decision"), state: "upcoming" },
  ];
}
