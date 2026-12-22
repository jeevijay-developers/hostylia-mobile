/**
 * Accountant NativeTabs (V2-PLAN §4, web order): Dashboard · Students ·
 * Payments · Invoices · Refunds.
 *
 * - iOS: system tab bar (Liquid Glass on iOS 26) with SF Symbols and
 *   minimise-on-scroll. Android: Material 3 navigation bar in brand tokens.
 * - Payments / Invoices / Refunds follow the web module gates
 *   (`payments_view`, `invoices_view`, `refunds`; finance keys default on for
 *   an Accountant, an explicit false in the role bag turns one off). The set
 *   comes from the workspace snapshot resolved BEFORE this mounts, so it never
 *   changes while mounted; the navigator is keyed by the workspace.
 * - One realtime channel on the assigned property's `invoices` (the only
 *   finance table in the publication; RLS filters it to invoice readers)
 *   keeps the finance screens of every tab live. Payments and refunds
 *   refresh on focus, pull to refresh and REFUND_* notifications.
 */
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useTranslation } from "react-i18next";

import { tabIcon } from "@/design/icons";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { useNativeTabsStyle } from "@/features/shell/tabs";
import { StaffLiveScope } from "@/features/staff/shared/live";
import { useNotificationsRealtime } from "@/lib/notifications";

/**
 * The read-only portal listens to finance changes only: invoices, plus payments and refunds once
 * B24 has published them (those two ride the B24 channel and are skipped before it is live).
 */
const LIVE_TABLES = ["invoices", "payments", "refunds"] as const;

export default function AccountantTabsLayout() {
  const { t } = useTranslation();
  const shell = useShellWorkspace();
  const style = useNativeTabsStyle();
  // One realtime channel for the header bells of every tab.
  useNotificationsRealtime();

  const can = shell.permissions.can;
  const showPayments = can("payments_view");
  const showInvoices = can("invoices_view");
  const showRefunds = can("refunds");

  return (
    <StaffLiveScope propertyId={shell.workspace.propertyId} tables={LIVE_TABLES}>
      <NativeTabs key={shell.key} backBehavior="history" {...style}>
        <NativeTabs.Trigger name="dashboard">
          <NativeTabs.Trigger.Label>{t("shell.accountant.dashboard")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("dashboard")} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="students">
          <NativeTabs.Trigger.Label>{t("shell.accountant.students")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tabIcon("students")} />
        </NativeTabs.Trigger>
        {showPayments ? (
          <NativeTabs.Trigger name="payments">
            <NativeTabs.Trigger.Label>{t("shell.accountant.payments")}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon {...tabIcon("payments")} />
          </NativeTabs.Trigger>
        ) : null}
        {showInvoices ? (
          <NativeTabs.Trigger name="invoices">
            <NativeTabs.Trigger.Label>{t("shell.accountant.invoices")}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon {...tabIcon("invoices")} />
          </NativeTabs.Trigger>
        ) : null}
        {showRefunds ? (
          <NativeTabs.Trigger name="refunds">
            <NativeTabs.Trigger.Label>{t("shell.accountant.refunds")}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon {...tabIcon("refunds")} />
          </NativeTabs.Trigger>
        ) : null}
      </NativeTabs>
    </StaffLiveScope>
  );
}
