/**
 * Warden Brief tab (`/warden/brief`): thin route wrapper. The Daily Brief is the
 * role-agnostic staff module src/features/staff/brief, rendered with the
 * warden StaffScope (property + permissions resolved before the tabs mount).
 */
import { BriefScreen } from "@/features/staff/brief/BriefScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenBriefRoute() {
  const props = useStaffModuleProps();
  return <BriefScreen {...props} />;
}
