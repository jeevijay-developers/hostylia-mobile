/**
 * Student NativeTabs (V2-PLAN §4): Home · Fees · Gate Pass · Mess · Complaints.
 *
 * - iOS: system tab bar (Liquid Glass on iOS 26) with SF Symbols, badges and
 *   minimise-on-scroll. Android: Material 3 navigation bar in brand tokens.
 * - Each tab is a folder with its own native Stack (`home/_layout.tsx`, …),
 *   because NativeTabs has no header options.
 * - Module flags come from the workspace snapshot resolved BEFORE this mounts
 *   (RoleShellGate). A module switched off for the student simply has no
 *   trigger; the set never changes while mounted. The navigator is keyed by
 *   the workspace, so a workspace switch starts from fresh tab stacks.
 */
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useTranslation } from "react-i18next";

import { tabIcon } from "@/design/icons";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { useNativeTabsStyle, useStudentTabBadges } from "@/features/shell/tabs";
import { useComplaintsRealtime } from "@/features/complaints/queries";
import { useGatePassesRealtime } from "@/features/gate-pass/queries";
import { useNoticesRealtime } from "@/features/notices/queries";
import { useNotificationsRealtime } from "@/lib/notifications";
import { useActiveStudentId, useStudentSelf } from "@/lib/student-queries";

export default function StudentTabsLayout() {
  const { t } = useTranslation();
  const shell = useShellWorkspace();
  const style = useNativeTabsStyle();
  const badges = useStudentTabBadges();
  // One realtime channel for the header bells of every tab.
  useNotificationsRealtime();

  const can = shell.permissions.can;
  const showFees = can("finance_view");
  const showGatePass = can("gate_passes_view");
  const showMess = can("mess_view");
  const showComplaints = can("complaints_view");
  // One gate-pass channel for the Gate Pass tab, the pass detail and the Home card.
  const studentId = useActiveStudentId();
  useGatePassesRealtime(showGatePass ? studentId : null);
  // One complaints channel for the tab, the detail and the tab badge.
  useComplaintsRealtime(showComplaints ? studentId : null);
  // One notices channel for the Home notice board, the Notices list and the detail.
  const propertyId = useStudentSelf().data?.property_id ?? null;
  useNoticesRealtime(can("notices_view") ? propertyId : null);

  return (
    <NativeTabs key={shell.key} {...style}>
      <NativeTabs.Trigger name="home">
        <NativeTabs.Trigger.Label>{t("student.home")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon {...tabIcon("home")} />
      </NativeTabs.Trigger>
      {showFees ? (
        <NativeTabs.Trigger name="fees">
          <NativeTabs.Trigger.Label>{t("student.fees")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("fees")} />
          <NativeTabs.Trigger.Badge hidden={!badges.fees}>{badges.fees}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
      ) : null}
      {showGatePass ? (
        <NativeTabs.Trigger name="gate-pass">
          <NativeTabs.Trigger.Label>{t("student.gatePass")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("gatePass")} />
        </NativeTabs.Trigger>
      ) : null}
      {showMess ? (
        <NativeTabs.Trigger name="mess">
          <NativeTabs.Trigger.Label>{t("student.mess")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("mess")} />
        </NativeTabs.Trigger>
      ) : null}
      {showComplaints ? (
        <NativeTabs.Trigger name="complaints">
          <NativeTabs.Trigger.Label>{t("student.complaints")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("complaints")} />
          <NativeTabs.Trigger.Badge hidden={!badges.complaints}>
            {badges.complaints}
          </NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
      ) : null}
    </NativeTabs>
  );
}
