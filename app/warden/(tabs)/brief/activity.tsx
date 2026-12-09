/**
 * Warden activity (`/warden/brief/activity`): thin wrapper over the staff Activity module.
 */
import { ActivityScreen } from "@/features/staff/activity/ActivityScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenActivityRoute() {
  const props = useStaffModuleProps();
  return <ActivityScreen {...props} />;
}
