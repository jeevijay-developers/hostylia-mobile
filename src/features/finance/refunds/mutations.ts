/**
 * Refund decision (Hostel Admin only; the RPC re-checks the role, the state
 * and maker-checker under a row lock): `fn_approve_refund(p_refund_id,
 * p_decision, p_reason)`, the same RPC web's `decideRefund` calls.
 *
 * - The reason is required (3–500) for both decisions before anything is
 *   sent (B21; identical before and after it ships).
 * - Approving your own request is refused here too, so it is never sent;
 *   the server stays the authority (it refuses with "Self-approval blocked").
 * - Money: nothing is optimistic. `decide` resolves after the server answered
 *   AND the refund reads refetched, so a decided row cannot be acted on again.
 * - One decision per refund at a time (`isBusy(id)`); a second swipe / tap
 *   while one is in flight is ignored.
 * - Approval does not pay anything out: payout stays on web (V2-PLAN §9).
 *
 * Not ported: web's extra `writeFinanceAudit` row (REFUND_APPROVED /
 * REFUND_REJECTED) is written with the service-role key on the web server.
 * The app cannot write it; `trg_refunds_audit` still records the change
 * (contract §B21 "audit unchanged").
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";

import { invalidateStaffDomains } from "@/features/staff/keys";
import { supabase } from "@/lib/supabase";

import { checkRefundReason, RefundDecisionError, refundDecisionErrorCode } from "./model";

export type RefundDecision = "APPROVED" | "REJECTED";

export interface DecideRefundInput {
  refundId: string;
  decision: RefundDecision;
  reason: string;
  /** refunds.initiated_by, to refuse self-approval before sending. */
  initiatedBy: string;
  /** The signed-in user. */
  userId: string | null;
}

export function useDecideRefund() {
  const qc = useQueryClient();
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());

  const mutation = useMutation({
    mutationFn: async (input: DecideRefundInput) => {
      const reasonIssue = checkRefundReason(input.reason);
      if (reasonIssue) throw new RefundDecisionError(reasonIssue, "");
      if (input.decision === "APPROVED" && input.userId !== null && input.initiatedBy === input.userId) {
        throw new RefundDecisionError("selfApproval", "");
      }
      const { data, error } = await supabase.rpc("fn_approve_refund", {
        p_refund_id: input.refundId,
        p_decision: input.decision,
        p_reason: input.reason.trim(),
      });
      if (error) {
        throw new RefundDecisionError(refundDecisionErrorCode(error), error.message);
      }
      const row: unknown = data;
      return row;
    },
  });

  const decide = useCallback(
    async (input: DecideRefundInput): Promise<"done" | "ignored"> => {
      if (inFlight.current.has(input.refundId)) return "ignored";
      inFlight.current.add(input.refundId);
      setBusy(new Set(inFlight.current));
      try {
        await mutation.mutateAsync(input);
        return "done";
      } finally {
        // Refetch the server's truth on success AND failure (another admin may
        // have decided first: "not pending"), before the row is released.
        await invalidateStaffDomains(qc, ["refunds"]);
        inFlight.current.delete(input.refundId);
        setBusy(new Set(inFlight.current));
      }
    },
    [mutation, qc],
  );

  const isBusy = useCallback((refundId: string) => busy.has(refundId), [busy]);

  return { decide, isBusy };
}
