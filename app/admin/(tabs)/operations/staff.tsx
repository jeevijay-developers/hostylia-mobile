/**
 * Admin staff roster (`/admin/operations/staff`): the staff Roster module with the admin StaffScope (read-only; staff are managed on web).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { StaffRosterScreen } from "@/features/staff/roster/StaffRosterScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminStaffRosterRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="staff">
      <StaffRosterScreen {...props} />
    </StaffModuleGuard>
  );
}
