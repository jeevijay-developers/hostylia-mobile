/**
 * Admin notices (`/admin/operations/notices`): the staff Notices module with the admin StaffScope (V4).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { NoticesScreen } from "@/features/staff/notices/NoticesScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminNoticesRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="notices">
      <NoticesScreen {...props} />
    </StaffModuleGuard>
  );
}
