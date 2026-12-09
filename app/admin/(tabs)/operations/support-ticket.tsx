/**
 * One support ticket (`/admin/operations/support-ticket?id=`): the thread,
 * replies and Close (web /admin/support/{ticketId}). From the Support list
 * and SUPPORT_TICKET_* notifications.
 */
import { useLocalSearchParams } from "expo-router";

import { SupportTicketScreen } from "@/features/admin/support/SupportTicketScreen";
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminSupportTicketRoute() {
  const props = useStaffModuleProps();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  return (
    <StaffModuleGuard module="support">
      <SupportTicketScreen tenantId={props.tenantId} ticketId={id ?? null} />
    </StaffModuleGuard>
  );
}
