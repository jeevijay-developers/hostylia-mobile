/**
 * Accountant Reports (`/accountant/dashboard/reports`, web /accountant/reports
 * AccountantReportsScreen; `reports_view`, off unless a Hostel Admin grants
 * it). Two reports behind a segmented control, as on web: Collections & aging
 * (fn_collection_report / fn_aging_buckets / fn_aging_invoices, refund-netted,
 * labelled "collections only, not P&L", unpaid-invoice CSV export) and
 * Occupancy (v_occupancy_summary, security_invoker: beds RLS decides what an
 * Accountant sees). Only the open report is mounted, so only its reads run.
 *
 * Reuses the staff report panels with the caller's own session. Web's
 * accountant overdue tile is not a link; an aging row opens the invoice
 * (read-only) inside the Dashboard tab when invoices are readable.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Screen, SegmentedControl, Text } from "@/design";
import { staffKey } from "@/features/staff/keys";
import { CollectionsPanel, OccupancyPanel } from "@/features/staff/reports/components/ReportPanels";

import { useFinance } from "../context";
import { FinanceNoProperty } from "../screens/FinanceNoProperty";
import { AccountantNoAccess } from "./AccountantFinanceRoutes";

type AccountantReportView = "collections" | "occupancy";
const VIEWS: readonly AccountantReportView[] = ["collections", "occupancy"];

export function AccountantReportsScreen({ canViewReports }: { canViewReports: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { scope, permissions, nav } = useFinance();
  const [view, setView] = useState<AccountantReportView>("collections");
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  if (!canViewReports) return <AccountantNoAccess />;
  if (!scope.propertyId) return <FinanceNoProperty />;

  const onRefresh = () => {
    setPullRefreshing(true);
    void qc
      .refetchQueries({ queryKey: staffKey(scope.tenantId, scope.propertyId, "reports"), type: "active" })
      .finally(() => setPullRefreshing(false));
  };

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh}>
      <Text variant="subhead" color="muted" className="px-1">
        {t("accountantReports.subtitle")}
      </Text>
      <SegmentedControl
        options={VIEWS.map((v) => ({ value: v, label: t(`accountantReports.views.${v}`) }))}
        value={view}
        onChange={setView}
        accessibilityLabel={t("staffReports.viewsLabel")}
      />
      {view === "collections" ? (
        <CollectionsPanel
          key={`${scope.propertyId}-collections`}
          scope={scope}
          canSeeCollected={permissions.canViewInvoices && permissions.canViewPayments && permissions.canViewRefunds}
          onOpenInvoice={permissions.canViewInvoices ? (id) => nav.toInvoice(id) : undefined}
        />
      ) : (
        <OccupancyPanel key={`${scope.propertyId}-occupancy`} scope={scope} showPropertyTotal={false} canExport />
      )}
    </Screen>
  );
}
