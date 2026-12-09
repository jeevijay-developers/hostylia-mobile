/**
 * Parent invoice detail (`/parent/fees/invoice?id=<invoice uuid>[&pay=1]`):
 * one invoice of the SELECTED linked child. The screen is the shared
 * `InvoiceDetailView` (the student's invoice detail) with the parent viewer:
 * Pay needs `can_pay_fees` + the child's KYC verified (web), the guardian is
 * the payer (B17), paid only on the webhook, PDFs on the device.
 *
 * - `pay=1` (Home "Pay" → Fees → the invoice to pay first): starts the pay
 *   flow once, when the invoice is loaded and payable.
 * - Security: the read filters by id AND the child's `student_id` under
 *   `invoices_parent_read`. An invoice of ANOTHER linked child (a fee
 *   notification without `student_id`, `?owner=` token) switches to that
 *   child once, before the `can_view_finance` check; any other id is
 *   "not found", and an in-app push never switches child.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { Screen } from "@/design";
import { FeeDetailSkeleton } from "@/features/fees/components";
import { isUuid } from "@/features/fees/model";
import { useStudentInvoice } from "@/features/fees/queries";
import { InvoiceDetailView } from "@/features/fees/screens/InvoiceDetailView";
import { ChildContextCaption } from "@/features/parent/ChildContextBar";
import { useParentFeesViewer, useSwitchToRecordOwner } from "@/features/parent/fees";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import type { ParentChild } from "@/lib/parent";

function ParentInvoiceDetail({ child, invoiceId }: { child: ParentChild; invoiceId: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ pay?: string }>();
  const viewer = useParentFeesViewer(child);
  const clearPay = useCallback(() => router.setParams({ pay: undefined }), [router]);
  return (
    <InvoiceDetailView
      viewer={viewer}
      invoiceId={invoiceId}
      header={<ChildContextCaption child={child} label={t("parentFees.invoiceFor", { name: child.student_name })} />}
      autoPay={params.pay === "1"}
      onAutoPayHandled={clearPay}
    />
  );
}

/**
 * The owner switch runs BEFORE the `can_view_finance` check: a fee link for a
 * sibling must reach that sibling even when the current child's fees are not
 * shared. Only then is "not shared" shown.
 */
function ParentInvoiceRouteBody({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const params = useLocalSearchParams<{ id?: string }>();
  const invoiceId = typeof params.id === "string" ? params.id : null;
  const canView = child.can_view_finance;
  // Same key as the view's read: one request, shared. No read without the flag.
  const invoiceQ = useStudentInvoice(canView ? child.student_id : null, invoiceId);
  const isSwitching = useSwitchToRecordOwner({
    kind: "invoice",
    scope,
    child,
    recordId: invoiceId,
    isMissing: !canView || (invoiceQ.isSuccess && !invoiceQ.data),
    isSettled: !canView || !isUuid(invoiceId) || invoiceQ.isSuccess || invoiceQ.isError,
  });

  if (isSwitching) {
    return (
      <Screen scrollEnabled={false}>
        <FeeDetailSkeleton />
      </Screen>
    );
  }
  if (!canView) return <ParentNotSharedScreen child={child} scope={scope} />;
  return <ParentInvoiceDetail child={child} invoiceId={invoiceId} />;
}

export default function ParentInvoiceDetailRoute() {
  return (
    <ParentScopeGate>
      {(child, scope) => <ParentInvoiceRouteBody key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
