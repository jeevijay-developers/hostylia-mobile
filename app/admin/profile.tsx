/**
 * Hostel Admin My profile (`/admin/profile`, web /admin/profile): the shared
 * staff Profile module in its Hostel Admin form (header avatar → Profile &
 * Settings → identity card).
 */
import { StaffProfileScreen } from "@/features/staff/profile/StaffProfileScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminProfileRoute() {
  const { tenantId, propertyId } = useStaffModuleProps();
  return <StaffProfileScreen role="HOSTEL_ADMIN" tenantId={tenantId} propertyId={propertyId} />;
}
