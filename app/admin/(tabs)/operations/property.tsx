/**
 * Admin property overview (`/admin/operations/property`): beds, residents,
 * trend, blocks, gender split and staff on duty for the active property
 * (web /admin/properties/{slug} Overview). Read-only; structure and settings
 * stay on web.
 */
import { PropertyOverviewScreen } from "@/features/admin/property/PropertyOverviewScreen";
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminPropertyOverviewRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="property">
      <PropertyOverviewScreen {...props} />
    </StaffModuleGuard>
  );
}
