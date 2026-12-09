/**
 * Approval queues (Phase 1 reference screen 5, also the warden Brief's KYC
 * section). Every decision is a SECURITY DEFINER RPC that re-checks role,
 * scope and state server-side; the app only shows the queue and forwards the
 * decision, and never updates a row optimistically.
 *
 * - KYC: src/features/staff/kyc (`fn_decide_kyc_document`, row-locked,
 *   PENDING-gated, writes document_reviews); only the pending count is here.
 * - Refunds: src/features/finance/refunds (`fn_approve_refund`, live,
 *   checked read-only 2026-12-08): HOSTEL_ADMIN only, PENDING_APPROVAL/DRAFT
 *   only, self-approval blocked (maker-checker); `trg_refunds_audit` audits
 *   the change and `trg_refunds_notify_status_change` notifies. The live
 *   function does not yet require a reason (B21), so the app requires one
 *   (3–500 chars, web `approveRefundSchema`) for both decisions.
 * - Leave: src/features/staff/leave (`review_leave_request`, live), shared
 *   with the warden leave screen; only the pending count is here.
 */
import { z } from "zod";

import { useRefundPendingCount } from "@/features/finance/refunds/queries";
import { useKycPendingCount } from "@/features/staff/kyc/queries";
import { useLeavePendingCount } from "@/features/staff/leave/queries";

// ─── KYC ────────────────────────────────────────────────────────────────────
// The KYC queue and its decision live in src/features/staff/kyc (paged,
// staffKey-scoped, one decision per document at a time), shared by the
// warden Students tab, the Brief and this tab.

/** Reason rule for decisions that need one (KYC reject, refunds). */
export const rejectionReasonSchema = z
  .string()
  .trim()
  .min(3, "approvals.errors.reasonShort")
  .max(500, "approvals.errors.reasonLong");

// ─── Refunds ────────────────────────────────────────────────────────────────
// The refund queue, history, detail and decision live in
// src/features/finance/refunds (paged, staffKey-scoped, role-agnostic reads;
// `fn_approve_refund` through RefundDecisionSheet). Only the count is used here.

// ─── Counts (tab badge + segment labels) ────────────────────────────────────

/** Pending counts per queue for a property (one head count each, same keys as the queues). */
export function useApprovalCounts(tenantId: string | null, propertyId: string | null) {
  const kyc = useKycPendingCount(tenantId, propertyId);
  const refunds = useRefundPendingCount({ tenantId, propertyId });
  const leave = useLeavePendingCount(tenantId, propertyId);
  const counts = {
    kyc: kyc.data ?? 0,
    refunds: refunds.data ?? 0,
    leave: leave.data ?? 0,
  };
  return { ...counts, total: counts.kyc + counts.refunds + counts.leave };
}
