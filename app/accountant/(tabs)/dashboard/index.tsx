/**
 * Accountant Dashboard (`/accountant/dashboard`, web AccountantDashboardScreen):
 * read-only finance KPIs, refunds to follow up, collection performance,
 * today / week / month collections, dues by age, recent payments and
 * invoices. Collections only, not P&L.
 */
import { AccountantDashboardScreen } from "@/features/finance/accountant/AccountantDashboardScreen";

export default function AccountantDashboardRoute() {
  return <AccountantDashboardScreen />;
}
