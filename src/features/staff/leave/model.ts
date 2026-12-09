/**
 * Staff leave review rules (pure). Web parity: src/components/attendance/
 * LeaveReviewPanel.tsx, src/schemas/leave.ts leaveReviewSchema and the live
 * `review_leave_request(p_request_id, p_decision, p_rejection_reason)` RPC
 * (SECURITY DEFINER, granted to authenticated; checked read-only 2026-12-07):
 *
 * - PENDING → APPROVED | REJECTED, once. Repeating the same decision is a
 *   no-op; changing a decision is refused ("already approved / rejected").
 * - Who: can_edit_attendance on the request's tenant / property / block
 *   (Hostel Admin always; a Warden with attendance_edit in scope). Never your
 *   own request.
 * - Reject needs a reason of 3–500 characters (the student sees it).
 * - Approve needs the student's stay to be ACTIVE / NOTICE_GIVEN; it writes
 *   ON_LEAVE attendance for every covered day (fn_apply_leave_to_attendance)
 *   and notifies the student.
 * - Visibility: leave_requests_staff_read = can_view_attendance (scope), so a
 *   Warden sees the property's requests with attendance_view.
 */
import type { StaffRole } from "../staff-scope";

export const STAFF_LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type StaffLeaveStatus = (typeof STAFF_LEAVE_STATUSES)[number];

export function parseLeaveStatus(value: string | string[] | undefined): StaffLeaveStatus {
  const raw = Array.isArray(value) ? value[0] : value;
  return STAFF_LEAVE_STATUSES.find((s) => s === raw) ?? "PENDING";
}

export interface StaffLeaveRow {
  id: string;
  studentId: string;
  studentName: string | null;
  admissionNumber: string | null;
  startDate: string;
  endDate: string;
  reason: string;
  remarks: string | null;
  status: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

/** Web staffAttendancePermissions.canReviewLeave (attendance_edit); admin always. */
export function canReviewLeave(role: StaffRole, can: (key: string) => boolean): boolean {
  return role === "HOSTEL_ADMIN" || can("attendance_edit");
}

/** Reject reason bounds (leaveReviewSchema + the RPC). */
export const LEAVE_REASON_MIN = 3;
export const LEAVE_REASON_MAX = 500;

/** Error codes shown as `staffLeave.errors.<code>`. */
export type LeaveReviewCode =
  | "forbidden"
  | "self"
  | "alreadyDecided"
  | "reasonRequired"
  | "inactiveStay"
  | "notFound"
  | "offline"
  | "generic";

/** Maps the RPC's English exceptions to translated codes (the message is kept for "generic"). */
export function leaveReviewCode(message: string): LeaveReviewCode {
  const m = message.toLowerCase();
  if (m.includes("network request failed") || m.includes("failed to fetch") || m.includes("network error")) return "offline";
  if (m.includes("your own leave request")) return "self";
  if (m.includes("not authorized") || m.includes("not authenticated")) return "forbidden";
  if (m.includes("has already been")) return "alreadyDecided";
  if (m.includes("rejection reason is required")) return "reasonRequired";
  if (m.includes("active stay")) return "inactiveStay";
  if (m.includes("not found")) return "notFound";
  return "generic";
}
