/**
 * Warden Profile (`/warden/profile`): thin wrapper over the staff Profile module.
 */
import { StaffProfileScreen } from "@/features/staff/profile/StaffProfileScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenProfileRoute() {
  const props = useStaffModuleProps();
  return <StaffProfileScreen {...props} />;
}
