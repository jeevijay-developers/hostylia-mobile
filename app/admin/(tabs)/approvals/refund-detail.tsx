/**
 * Admin refund detail (`/admin/approvals/refund-detail?id=`): the role-
 * agnostic finance refund screen with the admin decision (fn_approve_refund,
 * maker-checker server-side) for the active property.
 */
import { useLocalSearchParams, useRouter } from "expo-router";

import { ADMIN_WEB_REFUNDS_URL } from "@/features/admin/approvals/ApprovalsHubScreen";
import { RefundDetailScreen } from "@/features/finance/refunds/RefundDetailScreen";
import { StaffNoProperty } from "@/features/staff/components/StaffModuleGuard";
import { useStaffScope } from "@/features/staff/staff-scope";
import { adminStack, adminTab } from "@/lib/routes";

export default function AdminRefundDetailRoute() {
  const router = useRouter();
  const { tenantId, propertyId } = useStaffScope();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const raw = Array.isArray(params.id) ? params.id[0] : params.id;

  if (!propertyId) return <StaffNoProperty />;

  return (
    <RefundDetailScreen
      scope={{ tenantId, propertyId }}
      refundId={raw ?? null}
      canDecide
      canSeeGuardianNames
      webRefundsUrl={ADMIN_WEB_REFUNDS_URL}
      onOpenStudent={({ id, name }) => router.push({ pathname: adminStack.studentDetail, params: { id, name } })}
      onOpenRefund={(id) => router.push({ pathname: adminStack.refundDetail, params: { id } })}
      onBackFallback={() => router.replace({ pathname: adminTab.approvals, params: { segment: "refunds" } })}
    />
  );
}
