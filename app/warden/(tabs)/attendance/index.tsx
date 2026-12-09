/**
 * Warden Attendance tab (`/warden/attendance`, `?status=`): thin wrapper over the
 * staff Attendance module, behind its web guard (`attendance_view`).
 */
import { AttendanceScreen } from "@/features/staff/attendance/AttendanceScreen";
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenAttendanceRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="attendance">
      <AttendanceScreen {...props} />
    </StaffModuleGuard>
  );
}
