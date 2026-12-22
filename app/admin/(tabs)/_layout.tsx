/**
 * Hostel Admin NativeTabs (V2-PLAN §4): Dashboard · Approvals · Operations ·
 * Students · Finance.
 *
 * - iOS: system tab bar (Liquid Glass on iOS 26) with SF Symbols and
 *   minimise-on-scroll. Android: Material 3 navigation bar in brand tokens.
 * - Each tab is a folder with its own native Stack.
 * - Admin permissions are all true (V4), so the set is fixed; the navigator
 *   is keyed by the workspace snapshot, so a workspace switch starts fresh.
 *   A property switch does NOT remount the tabs: screens re-key their queries.
 */
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useTranslation } from "react-i18next";

import { tabIcon } from "@/design/icons";
import { useOperationsComplaintCounts } from "@/features/admin/operations/counts";
import { useSupportTicketCounts } from "@/features/admin/support/queries";
import { useApprovalCounts } from "@/features/approvals/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StaffLiveScope } from "@/features/staff/shared/live";
import { useStaffScope } from "@/features/staff/staff-scope";
import { badgeText, useNativeTabsStyle } from "@/features/shell/tabs";
import { useNotificationsRealtime } from "@/lib/notifications";

export default function AdminTabsLayout() {
  const { t } = useTranslation();
  const shell = useShellWorkspace();
  const style = useNativeTabsStyle();
  // Approvals badge: pending KYC + refunds + leave on the active property
  // (same query keys as the Approvals screen, so no extra reads once open).
  const { tenantId, propertyId: activePropertyId } = useStaffScope();
  const approvals = badgeText(useApprovalCounts(tenantId, activePropertyId).total);
  // Operations badge (web nav-badges "complaints" + "support"): unresolved
  // complaints on the active property (the hub chip's key) + Hostylia support
  // tickets waiting for the admin (the Profile & Settings row's key).
  const complaintsQ = useOperationsComplaintCounts({ tenantId, propertyId: activePropertyId });
  const supportQ = useSupportTicketCounts(tenantId);
  const operations = badgeText((complaintsQ.data?.unresolved ?? 0) + (supportQ.data?.waitingForYou ?? 0));
  // One realtime channel for the header bells of every tab.
  useNotificationsRealtime();

  return (
    // One realtime channel for the staff modules of the active property (re-subscribes on a switch).
    <StaffLiveScope propertyId={activePropertyId}>
      <NativeTabs key={shell.key} backBehavior="history" {...style}>
        <NativeTabs.Trigger name="dashboard">
          <NativeTabs.Trigger.Label>{t("shell.admin.dashboard")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("dashboard")} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="approvals">
          <NativeTabs.Trigger.Label>{t("shell.admin.approvals")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("approvals")} />
          <NativeTabs.Trigger.Badge hidden={!approvals}>{approvals}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="operations">
          <NativeTabs.Trigger.Label>{t("shell.admin.operations")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("operations")} />
          <NativeTabs.Trigger.Badge hidden={!operations}>{operations}</NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="students">
          <NativeTabs.Trigger.Label>{t("shell.admin.students")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("students")} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="finance">
          <NativeTabs.Trigger.Label>{t("shell.admin.finance")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("finance")} />
        </NativeTabs.Trigger>
      </NativeTabs>
    </StaffLiveScope>
  );
}
