/**
 * Staff Reports (web /warden/reports and /admin/reports): one report at a
 * time behind a segmented control, in the web order for the role
 * (`reportViews`). Same views / RPCs as web with the caller's JWT, so RLS and
 * property permissions decide what comes back. Warden: SLA · Occupancy ·
 * Attendance (no finance). Admin adds Collections & aging, labelled
 * "collections only, not P&L". Pull to refresh refetches every report.
 * The monthly attendance report exports as CSV through the share sheet (web
 * shows Export there for the warden too). The Hostel Admin also exports
 * Occupancy, SLA and the unpaid-invoice aging list (all rows) as CSV, as on
 * web (warden web hides those); admin SLA rows name the assigned warden; the
 * Overdue tile opens Finance → Outstanding dues and an aging row its invoice.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Screen, SegmentedControl, Text } from "@/design";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { staffKey } from "../keys";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { AttendancePanel, CollectionsPanel, OccupancyPanel, SlaPanel } from "./components/ReportPanels";
import { reportViews, type ReportView } from "./model";

/** Accepts a `?view=` deep link value (e.g. the admin dashboard's dues tile → "collections"). */
export function parseReportView(value: string | string[] | undefined): ReportView | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "sla" || raw === "occupancy" || raw === "attendance" || raw === "collections" ? raw : undefined;
}

export function ReportsScreen({
  role,
  tenantId,
  propertyId,
  initialView,
}: StaffModuleProps & { initialView?: ReportView }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const views = reportViews(role);
  // A view the role does not have (warden + "collections") falls back to the first.
  const [view, setView] = useState<ReportView>(
    initialView && views.includes(initialView) ? initialView : (views[0] ?? "sla"),
  );
  const day = useStaffToday(propertyId);
  const nav = useStaffNavigator();
  const isAdmin = role === "HOSTEL_ADMIN";
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  if (!propertyId) return <StaffNoProperty />;
  const scope = { tenantId, propertyId };

  const onRefresh = () => {
    setPullRefreshing(true);
    void qc.refetchQueries({ queryKey: staffKey(tenantId, propertyId, "reports"), type: "active" }).finally(() => setPullRefreshing(false));
  };

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh}>
      <Text variant="subhead" color="muted" className="px-1">
        {role === "HOSTEL_ADMIN" ? t("staffReports.subtitleAdmin") : t("staffReports.subtitleWarden")}
      </Text>
      <SegmentedControl
        options={views.map((v) => ({ value: v, label: t(`staffReports.views.${v}`) }))}
        value={view}
        onChange={setView}
        accessibilityLabel={t("staffReports.viewsLabel")}
      />
      {view === "sla" ? <SlaPanel scope={scope} isAdmin={isAdmin} /> : null}
      {view === "occupancy" ? <OccupancyPanel scope={scope} showPropertyTotal={isAdmin} canExport={isAdmin} /> : null}
      {view === "attendance" ? <AttendancePanel scope={scope} tz={day.tz} /> : null}
      {view === "collections" && isAdmin ? (
        <CollectionsPanel scope={scope} canSeeCollected onOpenDues={() => nav.toFinance("dues")} onOpenInvoice={(id) => nav.toInvoiceDetail(id)} />
      ) : null}
    </Screen>
  );
}
