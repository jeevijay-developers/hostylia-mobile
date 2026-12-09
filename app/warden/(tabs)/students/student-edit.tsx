/**
 * Warden edit student (`/warden/students/student-edit?id=&name=`): thin wrapper
 * over the staff Students module (B11 or Continue on web), behind `students_view`.
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";
import { StudentEditScreen } from "@/features/staff/students/StudentEditScreen";

export default function WardenStudentEditRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="students">
      <StudentEditScreen {...props} />
    </StaffModuleGuard>
  );
}
