/**
 * Admin reports (`/admin/operations/reports`): the staff Reports module with the admin StaffScope (V4).
 * `?view=` opens one report, e.g. the dashboard's dues tile → "collections" (Collections & aging).
 */
import { useLocalSearchParams } from "expo-router";

import { StaffModuleGuard } from "@/features/staff/components/StaffModuleGuard";
import { parseReportView, ReportsScreen } from "@/features/staff/reports/ReportsScreen";
import { useStaffModuleProps } from "@/features/staff/staff-scope";

export default function AdminReportsRoute() {
  const props = useStaffModuleProps();
  const params = useLocalSearchParams<{ view?: string | string[] }>();
  return (
    <StaffModuleGuard module="reports">
      <ReportsScreen {...props} initialView={parseReportView(params.view)} />
    </StaffModuleGuard>
  );
}
