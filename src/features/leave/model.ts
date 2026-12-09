/**
 * Student leave rules (pure). Web parity: src/components/attendance/
 * LeaveRequestsPanel.tsx + src/schemas/leave.ts, checked against the live
 * `leave_requests` constraints and the `request_leave` / `review_leave_request`
 * RPCs (2026-12-07):
 *
 * - Statuses: PENDING → APPROVED | REJECTED (a rejection always carries a
 *   reason of 3+ characters). There is no cancel: web has none, there is no
 *   student UPDATE policy and no RPC, so the app offers none either.
 * - Full-day leave, both dates included; only APPROVED leave shows as
 *   "On leave" in attendance and is left out of the attendance %.
 * - One student cannot have two PENDING / APPROVED requests that overlap
 *   (`leave_requests_no_overlap`).
 */
import { CircleCheck, CircleX, Clock, type LucideIcon } from "lucide-react-native";

import type { TimelineStep } from "@/design";
import type { StatusTone } from "@/theme/status";

export const LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

/** Same columns as web `useMyLeaveRequests`. */
export const LEAVE_COLUMNS =
  "id, student_id, start_date, end_date, reason, remarks, status, reviewed_at, rejection_reason, created_at";

/** Web `useMyLeaveRequests` reads the newest 50. */
export const LEAVE_LIMIT = 50;

export type LeaveRequest = {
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
};

export type LeaveFilter = "all" | "pending" | "approved" | "rejected";

export function isLeaveStatus(value: string): value is LeaveStatus {
  return (LEAVE_STATUSES as readonly string[]).includes(value);
}

export type LeaveVisual = { tone: StatusTone; icon: LucideIcon; labelKey: string };

/** Web STATUS_VIEW: Pending warning Clock, Approved success, Rejected destructive. */
export function leaveVisual(status: string): LeaveVisual {
  switch (status) {
    case "APPROVED":
      return { tone: "success", icon: CircleCheck, labelKey: "design.status.approved" };
    case "REJECTED":
      return { tone: "danger", icon: CircleX, labelKey: "design.status.rejected" };
    default:
      return { tone: "warning", icon: Clock, labelKey: "design.status.pending" };
  }
}

export function filterLeave(rows: readonly LeaveRequest[], filter: LeaveFilter): LeaveRequest[] {
  if (filter === "all") return [...rows];
  const status = filter.toUpperCase();
  return rows.filter((r) => r.status === status);
}

export function leaveCounts(rows: readonly LeaveRequest[]): Record<LeaveFilter, number> {
  return {
    all: rows.length,
    pending: rows.filter((r) => r.status === "PENDING").length,
    approved: rows.filter((r) => r.status === "APPROVED").length,
    rejected: rows.filter((r) => r.status === "REJECTED").length,
  };
}

/** PENDING / APPROVED requests whose range overlaps `start…end` (the DB exclusion rule). */
export function overlappingLeave(rows: readonly LeaveRequest[], start: string, end: string): LeaveRequest | null {
  return (
    rows.find(
      (r) => (r.status === "PENDING" || r.status === "APPROVED") && r.start_date <= end && r.end_date >= start,
    ) ?? null
  );
}

/** Is today inside an APPROVED leave? (shown on the list header). */
export function currentApprovedLeave(rows: readonly LeaveRequest[], today: string): LeaveRequest | null {
  return rows.find((r) => r.status === "APPROVED" && r.start_date <= today && r.end_date >= today) ?? null;
}

/** Submitted → under review → approved / rejected. */
export function leaveTimeline(
  row: LeaveRequest,
  t: (key: string, options?: Record<string, unknown>) => string,
  formatInstant: (iso: string) => string,
): TimelineStep[] {
  const submitted: TimelineStep = {
    key: "submitted",
    title: t("leave.timeline.submitted"),
    detail: formatInstant(row.created_at),
    state: "done",
  };
  if (row.status === "APPROVED") {
    return [
      submitted,
      {
        key: "approved",
        title: t("leave.timeline.approved"),
        detail: row.reviewed_at ? formatInstant(row.reviewed_at) : undefined,
        state: "done",
        tone: "success",
        icon: CircleCheck,
      },
    ];
  }
  if (row.status === "REJECTED") {
    return [
      submitted,
      {
        key: "rejected",
        title: t("leave.timeline.rejected"),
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
    submitted,
    { key: "review", title: t("leave.timeline.review"), detail: t("leave.timeline.reviewHint"), state: "current", icon: Clock },
    { key: "decision", title: t("leave.timeline.decision"), state: "upcoming" },
  ];
}
