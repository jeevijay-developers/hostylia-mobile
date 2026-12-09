/**
 * Warden notice detail (`/warden/brief/notice-detail?id=`): one notice, behind the `notices` guard.
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { NoticeDetailScreen } from "@/features/staff/notices/NoticeDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenNoticeDetailRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="notices">
      <NoticeDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
