/**
 * Accountant Edit profile (`/accountant/profile-edit`, web
 * AccountantProfileEditSheet): web `accountantProfileEditSchema` fields
 * (email read-only, address editable).
 */
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StaffProfileEditScreen } from "@/features/staff/profile/StaffProfileEditScreen";

export default function AccountantProfileEditRoute() {
  const { workspace } = useShellWorkspace();
  return <StaffProfileEditScreen role="ACCOUNTANT" tenantId={workspace.tenantId} propertyId={workspace.propertyId} />;
}
