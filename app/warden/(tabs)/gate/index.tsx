/**
 * Warden Gate tab (`/warden/gate`; `?tab=`, `?view=visitors-today` | `late-today` and
 * `?passId=` deep links): the staff Gate module behind its web guard
 * (`gate_any`).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { GateScreen } from "@/features/staff/gate/GateScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenGateRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="gate">
      <GateScreen {...props} />
    </StaffModuleGuard>
  );
}
