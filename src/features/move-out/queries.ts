/**
 * Student move-out notice (web src/lib/student-notice.ts `useMyNotice` +
 * GiveNotice.tsx).
 *
 * - Read: the student's open allocation with its notice fields (RLS
 *   "allocations student read" = own row + `student_profile_view`; not KYC
 *   gated, like web Home).
 * - Write: web `giveNotice` only forwards the student's own JWT to the
 *   SECURITY DEFINER RPC `give_notice`, so the app calls it directly. It
 *   re-checks ownership, ACTIVE status, reason 3–500 and the earliest date
 *   (IST today + notice period, lock-in), flips allocation + student to
 *   NOTICE_GIVEN and notifies staff + the student (MOVE_OUT_NOTICE_SUBMITTED).
 * - There is no withdraw: web has none and no RPC / policy allows it.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { isMoveOutQueryKey, moveOutKeys } from "@/features/attendance/keys";
import { useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import type { GiveNoticeInput } from "@/schemas/move-out";

/** Same open statuses as web Home's "my-current-allocation". */
const OPEN_ALLOCATION_STATUSES = [
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVE_OUT_INSPECTION",
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
] as const;

export type MoveOutNotice = {
  id: string;
  status: string;
  notice_period_days: number | null;
  lock_in_until: string | null;
  notice_given_at: string | null;
  requested_move_out_date: string | null;
  notice_reason: string | null;
  notice_remarks: string | null;
  start_date: string;
};

export function useMyMoveOutNotice(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: moveOutKeys.notice(tenantId, studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<MoveOutNotice | null> => {
      if (!studentId) return null;
      const { data, error } = await supabase
        .from("allocations")
        .select(
          "id, status, notice_period_days, lock_in_until, notice_given_at, requested_move_out_date, notice_reason, notice_remarks, start_date",
        )
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .in("status", OPEN_ALLOCATION_STATUSES)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export type GiveNoticeErrorCode =
  | "sessionExpired"
  | "forbidden"
  | "alreadyGiven"
  | "notActive"
  | "notFound"
  | "tooEarly"
  | "reasonShort"
  | "remarksLong";

export class GiveNoticeError extends Error {
  readonly code: GiveNoticeErrorCode;
  /** For `tooEarly`: the server's earliest date ("YYYY-MM-DD"), when given. */
  readonly earliest: string | null;
  constructor(code: GiveNoticeErrorCode, message: string, earliest: string | null = null) {
    super(message);
    this.name = "GiveNoticeError";
    this.code = code;
    this.earliest = earliest;
  }
}

/** Maps the `give_notice` RAISE messages (English, stable) to codes. */
function toNoticeError(error: { code?: string; message: string }): Error {
  const m = error.message;
  if (m.includes("Not authenticated")) return new GiveNoticeError("sessionExpired", m);
  if (m.includes("your own allocation")) return new GiveNoticeError("forbidden", m);
  if (m.includes("already been submitted")) return new GiveNoticeError("alreadyGiven", m);
  if (m.includes("only be given for an active allocation")) return new GiveNoticeError("notActive", m);
  if (m.includes("Allocation not found")) return new GiveNoticeError("notFound", m);
  if (m.includes("on or after")) {
    const date = /on or after (\d{4}-\d{2}-\d{2})/.exec(m)?.[1] ?? null;
    return new GiveNoticeError("tooEarly", m, date);
  }
  if (m.includes("Reason for leaving")) return new GiveNoticeError("reasonShort", m);
  if (m.includes("Remarks must be")) return new GiveNoticeError("remarksLong", m);
  if (error.code === "42501") return new GiveNoticeError("forbidden", m);
  return new Error(m);
}

export function useGiveNotice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GiveNoticeInput & { allocationId: string }) => {
      const { error } = await supabase.rpc("give_notice", {
        p_allocation_id: input.allocationId,
        p_requested_move_out_date: input.requested_move_out_date,
        p_reason: input.reason,
        p_remarks: input.remarks || undefined,
      });
      if (error) throw toNoticeError(error);
    },
    onSettled: () => {
      // Allocation + student status both move to NOTICE_GIVEN.
      void qc.invalidateQueries({ predicate: (q) => isMoveOutQueryKey(q.queryKey) });
      void qc.invalidateQueries({ queryKey: ["student-self"] });
    },
  });
}
