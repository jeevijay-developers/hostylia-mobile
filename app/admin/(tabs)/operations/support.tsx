/**
 * Admin support (`/admin/operations/support`): the Hostel Admin's tickets to
 * the Hostylia team (web /admin/support). Tenant-level: RLS
 * support_tickets_select_scoped (HOSTEL_ADMIN of the tenant).
 */
import { SupportScreen } from "@/features/admin/support/SupportScreen";
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminSupportRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="support">
      <SupportScreen tenantId={props.tenantId} />
    </StaffModuleGuard>
  );
}
