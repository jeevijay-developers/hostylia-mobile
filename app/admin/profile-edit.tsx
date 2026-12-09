/**
 * Hostel Admin Edit profile (`/admin/profile-edit`, web /admin/profile/edit):
 * web `adminProfileEditSchema` fields (email read-only, no address).
 */
import { StaffProfileEditScreen } from "@/features/staff/profile/StaffProfileEditScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminProfileEditRoute() {
  const { tenantId, propertyId } = useStaffModuleProps();
  return <StaffProfileEditScreen role="HOSTEL_ADMIN" tenantId={tenantId} propertyId={propertyId} />;
}
