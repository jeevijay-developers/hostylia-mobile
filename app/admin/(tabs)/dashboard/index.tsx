/**
 * Admin Dashboard (`/admin/dashboard`, V2-PLAN Phase 4.1): thin wrapper around
 * the dashboard module (src/features/admin/dashboard). The active property and
 * the admin StaffScope come from the shell's AdminPropertyProvider.
 */
import { AdminDashboardScreen } from "@/features/admin/dashboard/AdminDashboardScreen";

export default function AdminDashboardRoute() {
  return <AdminDashboardScreen />;
}
