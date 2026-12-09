/**
 * Warden complaint detail (`/warden/complaints/detail?id=`): thin wrapper over
 * the staff Complaints module, behind its web guard (`complaints`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { ComplaintDetailScreen } from "@/features/staff/complaints/ComplaintDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenComplaintDetailRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="complaints">
      <ComplaintDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
