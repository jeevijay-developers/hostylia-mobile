/**
 * The confirm step for a refund decision (admin only). Money is always
 * confirmed: a swipe or a button only opens this sheet with the decision
 * preset; nothing is sent until the admin gives a reason (3–500, B21) and
 * confirms.
 *
 * - Your own request: Approve is not offered (maker-checker); Reject is.
 * - Success: toast + success haptic, the sheet closes, the reads refetch.
 * - "Not pending any more" (another admin decided first) / "not found": the
 *   sheet closes with an error toast; the list / detail already refetched.
 * - Any other error stays inline in the sheet (with the error haptic).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { haptics, useNotify } from "@/design";
import { DecisionSheet, type Decision } from "@/features/approvals/DecisionSheet";
import { useFormatters } from "@/lib/format";

import { isOwnRefund, RefundDecisionError, refundDecisionErrorText } from "./model";
import { useDecideRefund } from "./mutations";

export interface RefundDecisionTarget {
  id: string;
  refundNumber: string;
  amountPaise: number;
  studentName: string | null;
  admissionNumber: string | null;
  mode: string;
  reason: string;
  initiatedAt: string;
  initiatedBy: string;
  /** "Priya · Accountant" when the caller resolved it. */
  initiatorLabel?: string | null;
  /** Preset from a swipe / button; null shows both decisions. */
  decision: Decision | null;
}

export function refundModeLabel(t: (key: string) => string, mode: string): string {
  return ["ORIGINAL_METHOD", "BANK_TRANSFER", "CASH", "OTHER"].includes(mode)
    ? t(`refundsAdmin.modes.${mode}`)
    : t("refundsAdmin.modes.OTHER");
}

export function RefundDecisionSheet({
  target,
  userId,
  timeZone,
  onClose,
  onDecided,
}: {
  target: RefundDecisionTarget | null;
  userId: string | null;
  /** Property time zone for the "raised" time. */
  timeZone?: string | null;
  onClose: () => void;
  onDecided?: (decision: Decision) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(timeZone);
  const notify = useNotify();
  const { decide, isBusy } = useDecideRefund();
  const [sheetError, setSheetError] = useState<string | null>(null);

  useEffect(() => {
    setSheetError(null);
  }, [target?.id, target?.decision]);

  const isOwn = target ? isOwnRefund(target.initiatedBy, userId) : false;
  // Your own request can only be rejected: never preset "approve" for it.
  const decision: Decision | null = target ? (isOwn && target.decision === "approve" ? "reject" : target.decision) : null;

  const description = !target
    ? undefined
    : decision === "reject"
      ? t("refundsAdmin.decide.rejectBody", { amount: fmt.money(target.amountPaise), name: target.studentName ?? t("refundsAdmin.unknownStudent") })
      : decision === "approve"
        ? t("refundsAdmin.decide.approveBody", { amount: fmt.money(target.amountPaise), name: target.studentName ?? t("refundsAdmin.unknownStudent") })
        : t("refundsAdmin.decide.body");

  return (
    <DecisionSheet
      isOpen={target !== null}
      onOpenChange={(open) => {
        if (!open && !(target && isBusy(target.id))) onClose();
      }}
      title={
        decision === "approve"
          ? t("refundsAdmin.decide.approveTitle", { number: target?.refundNumber ?? "" })
          : decision === "reject"
            ? t("refundsAdmin.decide.rejectTitle", { number: target?.refundNumber ?? "" })
            : t("approvals.refunds.sheetTitle")
      }
      description={description}
      summary={
        target
          ? [
              { label: t("approvals.fields.amount"), value: fmt.money(target.amountPaise) },
              { label: t("approvals.fields.student"), value: target.studentName ?? t("refundsAdmin.unknownStudent") },
              ...(target.admissionNumber ? [{ label: t("approvals.fields.admission"), value: target.admissionNumber }] : []),
              { label: t("approvals.fields.refund"), value: target.refundNumber },
              { label: t("approvals.fields.mode"), value: refundModeLabel(t, target.mode) },
              ...(target.initiatorLabel ? [{ label: t("refundsAdmin.fields.raisedBy"), value: target.initiatorLabel }] : []),
              { label: t("approvals.fields.raised"), value: fmt.dateTime(target.initiatedAt) },
              { label: t("approvals.fields.requestReason"), value: target.reason },
            ]
          : []
      }
      decision={decision}
      reasonRequired={{ approve: true, reject: true }}
      isMoney
      notice={isOwn ? t("approvals.refunds.ownNotice") : undefined}
      isApproveDisabled={isOwn}
      isPending={target ? isBusy(target.id) : false}
      errorMessage={sheetError}
      onConfirm={(next, reason) => {
        if (!target) return;
        setSheetError(null);
        void (async () => {
          try {
            const res = await decide({
              refundId: target.id,
              decision: next === "approve" ? "APPROVED" : "REJECTED",
              reason,
              initiatedBy: target.initiatedBy,
              userId,
            });
            if (res === "ignored") return;
            notify.success(
              next === "approve" ? t("approvals.refunds.approved") : t("approvals.refunds.rejected"),
              `${target.refundNumber} · ${fmt.money(target.amountPaise)}`,
            );
            onDecided?.(next);
            onClose();
          } catch (e) {
            const text = refundDecisionErrorText(e, t);
            if (e instanceof RefundDecisionError && (e.code === "notPending" || e.code === "notFound")) {
              notify.error(t("approvals.failed"), text);
              onClose();
              return;
            }
            haptics.error();
            setSheetError(text);
          }
        })();
      }}
    />
  );
}
