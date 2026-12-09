/**
 * Warden Edit Profile (`/warden/profile-edit`): thin wrapper over the staff Profile edit form.
 */
import { StaffProfileEditScreen } from "@/features/staff/profile/StaffProfileEditScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenProfileEditRoute() {
  const props = useStaffModuleProps();
  return <StaffProfileEditScreen {...props} />;
}
