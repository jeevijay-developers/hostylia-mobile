/**
 * Admin complaint detail (`/admin/operations/complaint-detail?id=`): the staff
 * Complaints module with the admin StaffScope (V4).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { ComplaintDetailScreen } from "@/features/staff/complaints/ComplaintDetailScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminComplaintDetailRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="complaints">
      <ComplaintDetailScreen {...props} />
    </StaffModuleGuard>
  );
}
