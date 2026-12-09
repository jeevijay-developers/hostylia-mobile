/**
 * Student move-out notice: the one schema for the mobile "Give notice" form.
 * Mirrors web `giveNoticeSchema` (src/schemas/student.ts: reason 3–500,
 * remarks ≤ 1000) and the earliest-date rule web checks before calling
 * `give_notice` (which re-checks it): the date must be on or after
 * max(today, today + notice period, lock-in end). Messages are i18n keys.
 */
import { z } from "zod";

import { shiftDateKey } from "@/lib/property-time";

export const NOTICE_REASON_MAX = 500;
export const NOTICE_REMARKS_MAX = 1000;

/**
 * Web GiveNoticeDialog `earliest`: the latest of today, today + the notice
 * period, and the lock-in end date ("YYYY-MM-DD" compare).
 */
export function earliestMoveOutDate(today: string, noticePeriodDays: number, lockInUntil: string | null): string {
  const candidates = [today, shiftDateKey(today, Math.max(0, noticePeriodDays)), lockInUntil ?? today];
  return candidates.reduce((a, b) => (a > b ? a : b));
}

export function makeGiveNoticeSchema(earliest: string) {
  return z.object({
    requested_move_out_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "moveOut.form.errors.date")
      .refine((v) => v >= earliest, "moveOut.form.errors.tooEarly"),
    reason: z
      .string()
      .trim()
      .min(3, "moveOut.form.errors.reasonShort")
      .max(NOTICE_REASON_MAX, "moveOut.form.errors.reasonLong"),
    remarks: z.string().trim().max(NOTICE_REMARKS_MAX, "moveOut.form.errors.remarksLong"),
  });
}

export type GiveNoticeInput = z.infer<ReturnType<typeof makeGiveNoticeSchema>>;
export type GiveNoticeField = "requested_move_out_date" | "reason" | "remarks";

export function giveNoticeFieldErrors(error: z.ZodError): Partial<Record<GiveNoticeField, string>> {
  const out: Partial<Record<GiveNoticeField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if ((field === "requested_move_out_date" || field === "reason" || field === "remarks") && out[field] === undefined) {
      out[field] = issue.message;
    }
  }
  return out;
}
