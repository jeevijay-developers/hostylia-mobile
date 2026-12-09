/**
 * Student leave request: the one schema for the mobile form. Mirrors web
 * `leaveRequestSchema` (src/schemas/leave.ts: reason 3–500, remarks ≤ 1000,
 * end on/after start) plus the two rules `request_leave()` enforces that the
 * form checks first: no start in the past (property's today) and at most 90
 * days per request. The RPC re-validates everything (ownership, overlap).
 * Messages are i18n keys.
 */
import { z } from "zod";

/** `request_leave`: "A single leave request can cover at most 90 days". */
export const LEAVE_MAX_DAYS = 90;
export const LEAVE_REASON_MAX = 500;
export const LEAVE_REMARKS_MAX = 1000;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "leave.form.errors.date");

/** Inclusive number of days in a "YYYY-MM-DD" range. */
export function leaveDayCount(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}

export function makeLeaveRequestSchema(today: string) {
  return z
    .object({
      start_date: isoDate,
      end_date: isoDate,
      reason: z
        .string()
        .trim()
        .min(3, "leave.form.errors.reasonShort")
        .max(LEAVE_REASON_MAX, "leave.form.errors.reasonLong"),
      remarks: z.string().trim().max(LEAVE_REMARKS_MAX, "leave.form.errors.remarksLong"),
    })
    .refine((v) => v.start_date >= today, { path: ["start_date"], message: "leave.form.errors.past" })
    .refine((v) => v.end_date >= v.start_date, { path: ["end_date"], message: "leave.form.errors.endBeforeStart" })
    .refine((v) => leaveDayCount(v.start_date, v.end_date) <= LEAVE_MAX_DAYS, {
      path: ["end_date"],
      message: "leave.form.errors.tooLong",
    });
}

export type LeaveRequestInput = z.infer<ReturnType<typeof makeLeaveRequestSchema>>;
export type LeaveField = "start_date" | "end_date" | "reason" | "remarks";

/** First i18n message key per field, for inline errors. */
export function leaveFieldErrors(error: z.ZodError): Partial<Record<LeaveField, string>> {
  const out: Partial<Record<LeaveField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      (field === "start_date" || field === "end_date" || field === "reason" || field === "remarks") &&
      out[field] === undefined
    ) {
      out[field] = issue.message;
    }
  }
  return out;
}
