/**
 * Query keys of the student Attendance and Leave domains (plan §3:
 * `[tenantId, studentId, domain, …]`).
 *
 * Import-free on purpose: `src/lib/notifications.ts` invalidates these on
 * LEAVE_REQUEST_* / MOVE_OUT_* rows without importing the query modules.
 */
type Id = string | null | undefined;

export const ATTENDANCE_DOMAIN = "attendance";
export const LEAVE_DOMAIN = "leave";
export const MOVE_OUT_DOMAIN = "move-out";

export const attendanceKeys = {
  all: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, ATTENDANCE_DOMAIN] as const,
  /** Roll-up from v_attendance_monthly_summary for one "YYYY-MM". */
  summary: (tenantId: string | null, studentId: Id, month: string) =>
    [tenantId, studentId ?? null, ATTENDANCE_DOMAIN, "summary", month] as const,
  /** Day-by-day `attendance` rows of one "YYYY-MM". */
  records: (tenantId: string | null, studentId: Id, month: string) =>
    [tenantId, studentId ?? null, ATTENDANCE_DOMAIN, "records", month] as const,
};

export const leaveKeys = {
  all: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, LEAVE_DOMAIN] as const,
  list: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, LEAVE_DOMAIN, "list"] as const,
  detail: (tenantId: string | null, studentId: Id, id: string) =>
    [tenantId, studentId ?? null, LEAVE_DOMAIN, "detail", id] as const,
};

export const moveOutKeys = {
  /** The student's open allocation with its notice fields. */
  notice: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, MOVE_OUT_DOMAIN] as const,
};

export function isAttendanceQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === ATTENDANCE_DOMAIN;
}

export function isLeaveQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === LEAVE_DOMAIN;
}

export function isMoveOutQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === MOVE_OUT_DOMAIN;
}

/** LEAVE_REQUEST_SUBMITTED / _APPROVED / _REJECTED (an approval also rewrites attendance). */
export function isLeaveEvent(eventType: string): boolean {
  return eventType.startsWith("LEAVE_REQUEST_");
}

/** MOVE_OUT_NOTICE_SUBMITTED / MOVE_OUT_COMPLETED / … */
export function isMoveOutEvent(eventType: string): boolean {
  return eventType.startsWith("MOVE_OUT_");
}
