/**
 * Hostel Admin Approvals tab root (`/admin/approvals?segment=&doc=&id=`):
 * thin wrapper over the admin Approvals hub (src/features/admin/approvals).
 */
import { ApprovalsHubScreen } from "@/features/admin/approvals/ApprovalsHubScreen";

export default function AdminApprovalsRoute() {
  return <ApprovalsHubScreen />;
}
