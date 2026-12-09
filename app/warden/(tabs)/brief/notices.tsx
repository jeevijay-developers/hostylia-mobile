/**
 * Warden notices (`/warden/brief/notices`): staff Notices module behind its web guard (`notices`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { NoticesScreen } from "@/features/staff/notices/NoticesScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenNoticesRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="notices">
      <NoticesScreen {...props} />
    </StaffModuleGuard>
  );
}
