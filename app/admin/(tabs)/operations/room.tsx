/**
 * One room (`?id=`), pushed from the Vacancy room list: facts, amenities,
 * photos (Hostel Admin adds / removes), beds with status and who holds them,
 * recent activity (web Rooms & beds room detail). Behind the Vacancy guard
 * (`rooms_beds_view`, V13).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { RoomDetailScreen } from "@/features/staff/vacancy/RoomDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function RoomDetailRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="vacancy">
      <RoomDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
