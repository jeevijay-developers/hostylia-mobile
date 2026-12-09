/**
 * Admin Students tab (`/admin/students`): thin wrapper over the staff Students
 * module (directory · move-outs · KYC, `?view=`), behind its web guard (`students_view`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";
import { StudentsScreen } from "@/features/staff/students/StudentsScreen";

export default function AdminStudentsRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="students">
      <StudentsScreen {...props} />
    </StaffModuleGuard>
  );
}
