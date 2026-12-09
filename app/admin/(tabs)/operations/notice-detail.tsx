/**
 * Admin notice detail (`/admin/operations/notice-detail?id=`): the staff Notices module with the admin StaffScope (V4).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { NoticeDetailScreen } from "@/features/staff/notices/NoticeDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminNoticeDetailRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="notices">
      <NoticeDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
