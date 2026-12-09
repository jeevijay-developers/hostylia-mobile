/**
 * Warden parent chats (`/warden/brief/messages`): the Messages inbox (web Topbar MessagesPanel, wardens only).
 */
import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { MessagesScreen } from "@/features/staff/messages/MessagesScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenMessagesRoute() {
  const props = useStaffModuleProps();
  return (
    <StaffModuleGuard module="messages">
      <MessagesScreen {...props} />
    </StaffModuleGuard>
  );
}
