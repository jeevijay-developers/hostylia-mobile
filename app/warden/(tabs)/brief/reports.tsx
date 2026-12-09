/**
 * Warden reports (`/warden/brief/reports`): staff Reports module behind its web guard (`reports_view`).
 * `?view=` opens one report (a view the warden does not have falls back to the first).
 */
import { useLocalSearchParams } from "expo-router";

import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { parseReportView, ReportsScreen } from "@/features/staff/reports/ReportsScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function WardenReportsRoute() {
  const props = useStaffModuleProps();
  const params = useLocalSearchParams<{ view?: string | string[] }>();
  return (
    <StaffModuleGuard module="reports">
      <ReportsScreen {...props} initialView={parseReportView(params.view)} />
    </StaffModuleGuard>
  );
}
