/**
 * Warden mess (`/warden/brief/mess`): staff Mess module behind its web guard (`mess_menus`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { MessScreen } from "@/features/staff/mess/MessScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenMessRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="mess">
      <MessScreen {...props} />
    </StaffModuleGuard>
  );
}
