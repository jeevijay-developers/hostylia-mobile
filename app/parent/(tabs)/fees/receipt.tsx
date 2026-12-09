/**
 * Parent payment / receipt detail (`/parent/fees/receipt?id=<payment uuid>`):
 * one payment of the SELECTED linked child. The shared `ReceiptView` with
 * the parent viewer; the receipt PDF is rendered on the device (V17, the
 * app never calls `generate-receipt`) and names the child even when the
 * hostel turned "view child profile" off.
 *
 * Security: the read filters by id AND the child's `student_id` under
 * `payments_student_read` (is_viewing_parent). A payment of another LINKED
 * child (notification `?owner=` token only) switches to that child once,
 * before the `can_view_finance` check; anything else is "not found".
 */
import { useLocalSearchParams } from "expo-router";

import { Screen } from "@/design";
import { FeeDetailSkeleton } from "@/features/fees/components";
import { isUuid } from "@/features/fees/model";
import { useStudentPayment } from "@/features/fees/queries";
import { ReceiptView } from "@/features/fees/screens/ReceiptView";
import { useParentFeesViewer, useSwitchToRecordOwner } from "@/features/parent/fees";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import type { ParentChild } from "@/lib/parent";

function ParentReceiptDetail({ child, paymentId }: { child: ParentChild; paymentId: string | null }) {
  const viewer = useParentFeesViewer(child);
  return <ReceiptView viewer={viewer} paymentId={paymentId} />;
}

/** Owner switch first (a sibling's payment link), then the `can_view_finance` check. */
function ParentReceiptRouteBody({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const params = useLocalSearchParams<{ id?: string }>();
  const paymentId = typeof params.id === "string" ? params.id : null;
  const canView = child.can_view_finance;
  const paymentQ = useStudentPayment(canView ? child.student_id : null, paymentId);
  const isSwitching = useSwitchToRecordOwner({
    kind: "payment",
    scope,
    child,
    recordId: paymentId,
    isMissing: !canView || (paymentQ.isSuccess && !paymentQ.data),
    isSettled: !canView || !isUuid(paymentId) || paymentQ.isSuccess || paymentQ.isError,
  });
  if (isSwitching) {
    return (
      <Screen scrollEnabled={false}>
        <FeeDetailSkeleton cards={2} />
      </Screen>
    );
  }
  if (!canView) return <ParentNotSharedScreen child={child} scope={scope} />;
  return <ParentReceiptDetail child={child} paymentId={paymentId} />;
}

export default function ParentReceiptRoute() {
  return (
    <ParentScopeGate>
      {(child, scope) => <ParentReceiptRouteBody key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
