/**
 * Admin activity (`/admin/operations/activity`): the staff Activity module with the admin StaffScope (V4).
 */
import { ActivityScreen } from "@/features/staff/activity/ActivityScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminActivityRoute() {
  const props = useStaffModuleProps();
  return <ActivityScreen {...props} />;
}
