/**
 * Warden gate pass detail (`/warden/gate/pass?id=`): thin wrapper over the
 * staff Gate module, behind its web guard (`gate_any`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { GatePassDetailScreen } from "@/features/staff/gate/GatePassDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenGatePassRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="gate">
      <GatePassDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
