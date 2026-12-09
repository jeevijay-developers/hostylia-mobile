/**
 * Warden notice composer (`/warden/brief/notice-compose`, edit `?id=`), behind the `notices` guard.
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { NoticeComposeScreen } from "@/features/staff/notices/NoticeComposeScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenNoticeComposeRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="notices">
      <NoticeComposeScreen {...props} />
    </StaffModuleGuard>
  );
}
