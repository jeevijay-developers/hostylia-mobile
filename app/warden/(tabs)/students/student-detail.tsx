/**
 * Warden student detail (`/warden/students/student-detail?id=&name=`): thin wrapper
 * over the staff Students module, behind its web guard (`students_view`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";
import { StudentDetailScreen } from "@/features/staff/students/StudentDetailScreen";

export default function WardenStudentDetailRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="students">
      <StudentDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
