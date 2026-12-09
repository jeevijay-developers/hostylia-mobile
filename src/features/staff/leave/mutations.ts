/**
 * Leave decision: the live `review_leave_request` RPC, the same call web's
 * reviewLeaveRequest server function makes with the user's client (web
 * src/lib/leave.functions.ts). The RPC re-checks scope, state and the reason.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";

import { supabase } from "@/lib/supabase";

import { invalidateStaffDomains } from "../keys";
import { leaveReviewCode, type LeaveReviewCode } from "./model";

export class LeaveReviewError extends Error {
  readonly code: LeaveReviewCode;
  constructor(code: LeaveReviewCode, message: string) {
    super(message);
    this.name = "LeaveReviewError";
    this.code = code;
  }
}

export interface ReviewLeaveInput {
  requestId: string;
  decision: "APPROVED" | "REJECTED";
  /** Required (3–500) when rejecting; the student sees it. */
  reason?: string;
}

/**
 * Approve / reject one request. `review` resolves after the server answered;
 * a request already in flight ignores further swipes / taps (`isBusy`). Leave
 * lists, counts and the attendance roster (approval writes ON_LEAVE rows)
 * refresh on success and on failure (a failure is often "already decided").
 * Never optimistic.
 */
export function useReviewLeave() {
  const qc = useQueryClient();
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());

  const { mutateAsync } = useMutation({
    mutationFn: async ({ requestId, decision, reason }: ReviewLeaveInput) => {
      const trimmed = reason?.trim() ?? "";
      if (decision === "REJECTED" && trimmed.length < 3) throw new LeaveReviewError("reasonRequired", "reason");
      try {
        const { error } = await supabase.rpc("review_leave_request", {
          p_request_id: requestId,
          p_decision: decision,
          ...(decision === "REJECTED" ? { p_rejection_reason: trimmed } : {}),
        });
        if (error) throw new Error(error.message);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new LeaveReviewError(leaveReviewCode(message), message);
      }
    },
    onSettled: () =>
      Promise.all([
        invalidateStaffDomains(qc, ["leave", "attendance"]),
        qc.invalidateQueries({ queryKey: ["attendance"] }),
        qc.invalidateQueries({ queryKey: ["leave-requests"] }),
      ]),
  });

  const review = useCallback(
    async (input: ReviewLeaveInput): Promise<"done" | "ignored"> => {
      if (inFlight.current.has(input.requestId)) return "ignored";
      inFlight.current.add(input.requestId);
      setBusy(new Set(inFlight.current));
      try {
        await mutateAsync(input);
        return "done";
      } finally {
        inFlight.current.delete(input.requestId);
        setBusy(new Set(inFlight.current));
      }
    },
    [mutateAsync],
  );

  return { review, isBusy: (requestId: string) => busy.has(requestId) };
}
