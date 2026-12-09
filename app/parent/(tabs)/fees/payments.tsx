/**
 * Parent payment history and receipts
 * (`/parent/fees/payments?mode=history|receipts[&invoiceId=]`; web
 * ParentPaymentHistory "View all"): the SELECTED linked child's payments,
 * newest first, through the shared `PaymentsView`. Each row opens the
 * receipt (share the PDF there). Also the Profile & Settings
 * "Payments & receipts" row.
 *
 * Legacy PAYMENT_RECEIPT notifications carry only `payment_number` (no id,
 * no `student_id`): routing opens `?mode=receipts&paymentNumber=&owner=`.
 * The payment's owner is read under RLS (`payments_student_read`) and the
 * scope switches once to that LINKED child, before the `can_view_finance`
 * check, so the receipts shown are the right child's.
 */
import { useLocalSearchParams } from "expo-router";

import { Screen } from "@/design";
import { FeeDetailSkeleton } from "@/features/fees/components";
import { PaymentsView } from "@/features/fees/screens/PaymentsView";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import { useParentFeesViewer, useSwitchToRecordOwner } from "@/features/parent/fees";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import type { ParentChild } from "@/lib/parent";

function ParentPayments({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const viewer = useParentFeesViewer(child);
  return <PaymentsView viewer={viewer} header={<ChildContextBar child={child} scope={scope} />} />;
}

function ParentPaymentsRouteBody({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const params = useLocalSearchParams<{ paymentNumber?: string }>();
  const paymentNumber = typeof params.paymentNumber === "string" && params.paymentNumber ? params.paymentNumber : null;
  // The list itself is the current child's; only a numbered link asks "whose payment?".
  const isSwitching = useSwitchToRecordOwner({
    kind: "payment",
    scope,
    child,
    recordId: null,
    recordNumber: paymentNumber,
    isMissing: paymentNumber !== null,
    isSettled: true,
  });
  if (isSwitching) {
    return (
      <Screen scrollEnabled={false}>
        <FeeDetailSkeleton cards={2} />
      </Screen>
    );
  }
  if (!child.can_view_finance) return <ParentNotSharedScreen child={child} scope={scope} />;
  return <ParentPayments child={child} scope={scope} />;
}

export default function ParentPaymentsRoute() {
  return (
    <ParentScopeGate>
      {(child, scope) => <ParentPaymentsRouteBody key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
