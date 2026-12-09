/**
 * Admin Properties (`/admin/operations/properties`, web /admin/properties):
 * every property of the tenant with status, beds, residents and occupancy.
 * A card makes that property active and opens its overview. Read-only; the
 * property wizard stays on web.
 */
import { PropertiesScreen } from "@/features/admin/property/PropertiesScreen";
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";

export default function AdminPropertiesRoute() {
  return (
    <StaffModuleGuard module="property">
      <PropertiesScreen />
    </StaffModuleGuard>
  );
}
