/**
 * Warden NativeTabs (V2-PLAN §4): Brief · Students · Attendance · Complaints · Gate.
 *
 * - iOS: system tab bar (Liquid Glass on iOS 26) with SF Symbols, badges and
 *   minimise-on-scroll. Android: Material 3 navigation bar in brand tokens.
 * - Each tab is a folder with its own native Stack, because NativeTabs has
 *   no header options.
 * - `StaffLiveScope`: one realtime channel for every staff module and badge
 *   (gate passes, complaints, gate events, attendance of the property).
 * - Tabs follow web dashboard-nav (WARDEN): Attendance, Complaints and Gate
 *   are hidden when their module key is off (attendance_view, complaints,
 *   gate_any), which only happens with a customised (non-empty) bag. Brief
 *   and Students always show (web Students has no nav key; the page itself
 *   refuses without students_view). The permissions come from the shell
 *   snapshot and the navigator is keyed by it (RoleShellGate), so the set is
 *   fixed per mount and a workspace switch starts fresh.
 */
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useTranslation } from "react-i18next";

import { tabIcon } from "@/design/icons";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { canOpenStaffModule } from "@/features/staff/modules";
import { StaffLiveScope } from "@/features/staff/shared/live";
import { useStaffScope } from "@/features/staff/staff-scope";
import { useNativeTabsStyle, useWardenTabBadges } from "@/features/shell/tabs";
import { useNotificationsRealtime } from "@/lib/notifications";

export default function WardenTabsLayout() {
  const { t } = useTranslation();
  const shell = useShellWorkspace();
  const style = useNativeTabsStyle();
  const badges = useWardenTabBadges();
  const { propertyId, permissions } = useStaffScope();
  const { can } = permissions;
  // One realtime channel for the header bells of every tab.
  useNotificationsRealtime();

  return (
    <StaffLiveScope propertyId={propertyId}>
      <NativeTabs key={shell.key} backBehavior="history" {...style}>
        <NativeTabs.Trigger name="brief">
          <NativeTabs.Trigger.Label>{t("warden.brief")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("brief")} />
          <NativeTabs.Trigger.Badge hidden={!badges.brief}>{badges.brief}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="students">
          <NativeTabs.Trigger.Label>{t("warden.students")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("students")} />
          <NativeTabs.Trigger.Badge hidden={!badges.students}>{badges.students}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="attendance" hidden={!canOpenStaffModule(can, "attendance")}>
          <NativeTabs.Trigger.Label>{t("warden.attendance")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("attendance")} />
          <NativeTabs.Trigger.Badge hidden={!badges.attendance}>{badges.attendance}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="complaints" hidden={!canOpenStaffModule(can, "complaints")}>
          <NativeTabs.Trigger.Label>{t("warden.complaints")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("complaints")} />
          <NativeTabs.Trigger.Badge hidden={!badges.complaints}>
            {badges.complaints}
          </NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="gate" hidden={!canOpenStaffModule(can, "gate")}>
          <NativeTabs.Trigger.Label>{t("warden.gate")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("gate")} />
          <NativeTabs.Trigger.Badge hidden={!badges.gate}>{badges.gate}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
      </NativeTabs>
    </StaffLiveScope>
  );
}
