/**
 * Warden leave requests (`/warden/attendance/leave`, `?status=`, `?id=`): thin
 * wrapper over the staff leave review module. Opening needs `attendance_view`
 * (the Attendance guard, = the leave_requests read policy); deciding needs
 * `attendance_edit` (checked inside the module and by review_leave_request).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { LeaveReviewScreen } from "@/features/staff/leave/LeaveReviewScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenLeaveReviewRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="attendance">
      <LeaveReviewScreen {...props} />
    </StaffModuleGuard>
  );
}
