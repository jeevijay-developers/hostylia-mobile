/**
 * Admin notice composer (`/admin/operations/notice-compose`, edit `?id=`) with the admin StaffScope (V4).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { NoticeComposeScreen } from "@/features/staff/notices/NoticeComposeScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminNoticeComposeRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="notices">
      <NoticeComposeScreen {...props} />
    </StaffModuleGuard>
  );
}
