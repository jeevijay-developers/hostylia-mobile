/**
 * Warden vacancy (`/warden/brief/vacancy`): read-only rooms and beds behind the `rooms_beds_view` guard (V13).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { VacancyScreen } from "@/features/staff/vacancy/VacancyScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenVacancyRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="vacancy">
      <VacancyScreen {...props} />
    </StaffModuleGuard>
  );
}
