/**
 * Parent Fees (V2-PLAN Phase 5 step 5; web /parent/payments =
 * ParentPaymentsScreen): the student fees modules, parameterised for the
 * GUARDIAN payer and the SELECTED linked child.
 *
 * Rules (web, unchanged):
 * - The whole tab needs the link's `can_view_finance` (what
 *   `invoices_parent_read` / `payments_student_read` check through
 *   `is_viewing_parent`); ParentScopeGate shows "not shared" otherwise.
 * - Pay needs `can_pay_fees` AND the child's KYC verified (web locks Pay
 *   with `useKycComplete(studentId)`, a `documents` read); the Edge Function
 *   re-checks the live link (B17) and is the only place an order is made.
 * - Paid only on the signed webhook (shared `usePayInvoice` confirmation
 *   sheet); receipts and invoices are rendered on the device (V17).
 *
 * Deep links: a fee notification may name an invoice (or payment) of
 * ANOTHER linked child (FEE_REMINDER carries no `student_id`). The owner is
 * read under RLS (only rows the parent may view come back) and switched to
 * only if it is in the linked list (`useSwitchToRecordOwner`). Nothing is
 * inferred from anything else.
 */
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { WEB_PARENT_FEES_URL } from "@/features/fees/components";
import { FEES_DOMAIN } from "@/features/fees/keys";
import { isUuid } from "@/features/fees/model";
import type { FeesViewer } from "@/features/fees/viewer";
import { useMyProfileSummary } from "@/features/shell/header";
import type { ParentChild } from "@/lib/parent";
import { parentStack, parentTab } from "@/lib/routes";
import { supabase } from "@/lib/supabase";

import { firstNameOf } from "./format";
import { useApplyOwnerSwitch, useOwnerLink } from "./owner-link";
import { useChildKyc, type ChildKycState } from "./queries";
import type { ParentScope } from "./scope";

export interface ParentFeesViewer extends FeesViewer {
  kyc: ChildKycState | undefined;
  isKycLoading: boolean;
  firstName: string;
}

export function useParentFeesViewer(child: ParentChild): ParentFeesViewer {
  const { t } = useTranslation();
  const router = useRouter();
  const profile = useMyProfileSummary();
  // The live KYC read (re-read every 30 s until verified) only runs when it
  // can change the outcome: parent payments on AND documents shared (without
  // `can_view_documents`, `documents parent read` returns nothing, so it
  // could never succeed and would poll all session).
  const canReadKyc = child.can_pay_fees && child.can_view_documents;
  const kycQ = useChildKyc(canReadKyc ? child.tenant_id : null, child.student_id, { live: true });
  const firstName = firstNameOf(child.student_name) || child.student_name;
  const kyc = canReadKyc ? kycQ.data : undefined;
  // Web: a failed read counts as "not verified" (the lock stays closed).
  const isKycLoading = canReadKyc && kycQ.isLoading;
  const isKycVerified = kyc === "verified";
  const canPay = child.can_pay_fees && isKycVerified;
  const payerName = profile.data?.full_name ?? undefined;

  return useMemo<ParentFeesViewer>(
    () => ({
      payer: "guardian",
      studentId: child.student_id,
      isStudentLoading: false,
      propertyId: child.property_id,
      canPay,
      isPayPending: child.can_pay_fees && isKycLoading,
      payBlockedNote: !child.can_pay_fees
        ? t("parentFees.payNotEnabled")
        : isKycVerified
          ? null
          : !child.can_view_documents
            ? t("parentFees.kycHiddenBody", { name: firstName })
            : t("parentFees.kycBody", { name: firstName }),
      // The PAYER's details (the parent), never the child's.
      prefill: payerName ? { name: payerName } : undefined,
      documents: { residentName: child.student_name },
      webFeesUrl: WEB_PARENT_FEES_URL,
      copy: {
        invoiceNotFound: t("parentFees.invoiceNotFound", { name: firstName }),
        receiptNotFound: t("parentFees.receiptNotFound", { name: firstName }),
      },
      open: {
        invoice: (id: string) => router.push({ pathname: parentStack.invoiceDetail, params: { id } }),
        receipt: (id: string) => router.push({ pathname: parentStack.receipt, params: { id } }),
        payments: ({ mode, invoiceId }: { mode: "history" | "receipts"; invoiceId?: string }) =>
          router.push({ pathname: parentStack.payments, params: invoiceId ? { mode, invoiceId } : { mode } }),
        feesTab: () => router.replace(parentTab.fees),
      },
      kyc,
      isKycLoading,
      firstName,
    }),
    [canPay, child, firstName, isKycLoading, isKycVerified, kyc, payerName, router, t],
  );
}

/**
 * Which linked child owns an invoice / payment the current child does not
 * have (a fee notification for a sibling). Runs only when `enabled` (an
 * unconsumed owner link and the record was not found for the current child).
 * A payment can be named by id or, on legacy PAYMENT_RECEIPT rows, by its
 * `payment_number`. RLS returns the row only if the parent may view it
 * (is_viewing_parent); the caller still checks the id against the linked list
 * before switching.
 */
function useRecordOwner(
  kind: "invoice" | "payment",
  tenantId: string | null,
  studentId: string,
  recordId: string | null,
  recordNumber: string | null,
  enabled: boolean,
) {
  const byId = isUuid(recordId);
  const byNumber = kind === "payment" && !byId && !!recordNumber;
  return useQuery({
    queryKey: [tenantId, studentId, FEES_DOMAIN, "owner", kind, recordId ?? "", recordNumber ?? ""] as const,
    enabled: enabled && !!tenantId && (byId || byNumber),
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!tenantId) return null;
      if (isUuid(recordId)) {
        const res =
          kind === "invoice"
            ? await supabase
                .from("invoices")
                .select("student_id")
                .eq("id", recordId)
                .eq("tenant_id", tenantId)
                .is("deleted_at", null)
                .maybeSingle()
            : await supabase.from("payments").select("student_id").eq("id", recordId).eq("tenant_id", tenantId).maybeSingle();
        if (res.error) throw new Error(res.error.message);
        return res.data?.student_id ?? null;
      }
      if (kind !== "payment" || !recordNumber) return null;
      const res = await supabase
        .from("payments")
        .select("student_id")
        .eq("payment_number", recordNumber)
        .eq("tenant_id", tenantId)
        .limit(1)
        .maybeSingle();
      if (res.error) throw new Error(res.error.message);
      return res.data?.student_id ?? null;
    },
  });
}

/**
 * Switches ONCE to the linked child that owns the record, for a notification
 * link without `student_id` (`?owner=` token, see owner-link.ts). Never for an
 * in-app push, and never after the parent switched child under an open
 * detail (that shows "not found" for the new child). Returns true while the
 * lookup / switch is in flight, so the screen keeps its skeleton instead of
 * flashing "not found" / "not shared".
 */
export function useSwitchToRecordOwner({
  kind,
  scope,
  child,
  recordId,
  recordNumber = null,
  isMissing,
  isSettled,
}: {
  kind: "invoice" | "payment";
  scope: ParentScope;
  child: ParentChild;
  recordId: string | null;
  /** Legacy PAYMENT_RECEIPT rows name the payment by number only. */
  recordNumber?: string | null;
  /** The record is not visible for the current child (read empty, or the flag is off). */
  isMissing: boolean;
  /** The current child's read has finished (or was not needed). */
  isSettled: boolean;
}): boolean {
  const link = useOwnerLink();
  const canLookup = isUuid(recordId) || (kind === "payment" && !!recordNumber);
  const lookupEnabled = !!link.token && isMissing && canLookup;
  const owner = useRecordOwner(kind, scope.tenantId, child.student_id, recordId, recordNumber, lookupEnabled);
  const ownerId = lookupEnabled ? (owner.data ?? null) : null;
  const target =
    ownerId && ownerId !== child.student_id && scope.children.some((c) => c.student_id === ownerId) ? ownerId : null;
  useApplyOwnerSwitch({
    link,
    scope,
    target,
    isDone: (isSettled && !isMissing) || (isMissing && !canLookup) || owner.isSuccess || owner.isError,
  });
  return lookupEnabled && (owner.isLoading || target !== null);
}
