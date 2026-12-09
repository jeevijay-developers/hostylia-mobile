/**
 * One parent chat (`/warden/brief/conversation?id=`): the thread behind the `messages` guard.
 * The id comes from a deep link: anything but a UUID shows "not found" and never
 * reaches the realtime filter (QA SEC-3).
 */
import { useLocalSearchParams } from "expo-router";

import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { ConversationScreen } from "@/features/staff/messages/ConversationScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";
import { isUuid } from "@/lib/uuid";

export default function WardenConversationRoute() {
  const props = useStaffModuleProps();
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <StaffModuleGuard module="messages">
      <ConversationScreen {...props} conversationId={isUuid(id) ? id : null} />
    </StaffModuleGuard>
  );
}
