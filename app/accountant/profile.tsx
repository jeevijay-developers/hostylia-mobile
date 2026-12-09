/**
 * Accountant My profile (`/accountant/profile`, web /accountant/profile): the
 * shared staff Profile module in its Accountant form. The workspace gives the
 * tenant and the assigned property (cache scope only; the reads are the
 * caller's own rows).
 */
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StaffProfileScreen } from "@/features/staff/profile/StaffProfileScreen";

export default function AccountantProfileRoute() {
  const { workspace } = useShellWorkspace();
  return <StaffProfileScreen role="ACCOUNTANT" tenantId={workspace.tenantId} propertyId={workspace.propertyId} />;
}
