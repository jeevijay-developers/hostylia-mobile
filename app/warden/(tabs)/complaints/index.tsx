/**
 * Warden Complaints tab (`/warden/complaints?status=&complaintId=`): thin wrapper
 * over the staff Complaints module, behind its web guard (`complaints`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { ComplaintsScreen } from "@/features/staff/complaints/ComplaintsScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenComplaintsRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="complaints">
      <ComplaintsScreen {...props} />
    </StaffModuleGuard>
  );
}
