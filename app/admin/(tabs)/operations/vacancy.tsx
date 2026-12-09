/**
 * Admin vacancy (`/admin/operations/vacancy`): the staff Vacancy module with the admin StaffScope.
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { VacancyScreen } from "@/features/staff/vacancy/VacancyScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminVacancyRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="vacancy">
      <VacancyScreen {...props} />
    </StaffModuleGuard>
  );
}
