/**
 * Accountant Reports (`/accountant/dashboard/reports`, from Profile & Settings;
 * web /accountant/reports, `reports_view`): Collections & aging (collections
 * only, not P&L) and Occupancy, read-only.
 */
import { AccountantReportsScreen } from "@/features/finance/accountant/AccountantReportsScreen";
import { useShellWorkspace } from "@/features/shell/shell-workspace";

export default function AccountantReportsRoute() {
  const { permissions } = useShellWorkspace();
  return <AccountantReportsScreen canViewReports={permissions.can("reports_view")} />;
}
