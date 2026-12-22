/**
 * Parent NativeTabs (V2-PLAN §4): Home · Gate Pass · Attendance · Fees · Chat.
 * Complaints is a Home quick action (web has it as tab 5; mobile uses Chat).
 *
 * - iOS: system tab bar (Liquid Glass on iOS 26) with SF Symbols and
 *   minimise-on-scroll. Android: Material 3 navigation bar in brand tokens.
 * - Each tab is a folder with its own native Stack.
 * - All five triggers are always present: the link's permission flags belong
 *   to the selected CHILD, which the parent can switch without a workspace
 *   change, so hiding tabs by flag would add/remove triggers after mount
 *   (NativeTabs remounts and loses every stack). Each screen shows its own
 *   "not shared with you" state instead, as before.
 * - Chat carries the unread badge: messages from the hostel the parent has
 *   not read, across every linked child of this hostel (the Chat screen
 *   points at a sibling with unread messages). One realtime channel on the
 *   parent's conversations keeps it live from every tab.
 */
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useTranslation } from "react-i18next";

import { tabIcon } from "@/design/icons";
import { useParentChatLive, useParentChatUnread } from "@/features/parent/chat";
import { useParentScope } from "@/features/parent/scope";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { badgeText, useNativeTabsStyle } from "@/features/shell/tabs";
import { useNotificationsRealtime } from "@/lib/notifications";

export default function ParentTabsLayout() {
  const { t } = useTranslation();
  const shell = useShellWorkspace();
  const style = useNativeTabsStyle();
  // One realtime channel for the header bells of every tab.
  useNotificationsRealtime();
  const scope = useParentScope();
  const unread = useParentChatUnread(scope);
  useParentChatLive(unread.data?.conversationIds);
  const chatBadge = badgeText(unread.data?.total ?? 0);

  return (
    <NativeTabs key={shell.key} backBehavior="history" {...style}>
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Label>{t("parent.nav.home")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon {...tabIcon("home")} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="gate-pass">
        <NativeTabs.Trigger.Label>{t("parent.nav.gatePass")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon {...tabIcon("gatePass")} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="attendance">
        <NativeTabs.Trigger.Label>{t("parent.nav.attendance")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon {...tabIcon("attendance")} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="fees">
        <NativeTabs.Trigger.Label>{t("parent.nav.fees")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon {...tabIcon("fees")} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chat">
        <NativeTabs.Trigger.Label>{t("parent.nav.chat")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon {...tabIcon("chat")} />
        <NativeTabs.Trigger.Badge hidden={!chatBadge}>{chatBadge}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
