/**
 * Admin gate pass detail (`/admin/operations/gate-pass?id=`): the staff Gate
 * module with the admin StaffScope (V4).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { GatePassDetailScreen } from "@/features/staff/gate/GatePassDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminGatePassRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="gate">
      <GatePassDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
