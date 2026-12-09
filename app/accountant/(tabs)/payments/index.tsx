/**
 * Accountant Payments (`/accountant/payments`, web /accountant/payments,
 * `payments_view`): the role-agnostic finance list, read-only (no record
 * cash on mobile, V1). `?today=1` = today's successful payments (Dashboard
 * "Today's collection"); `?q=` = initial search (PAYMENT_RECEIPT carries the
 * payment number). The screen re-keys on these params.
 */
import { useLocalSearchParams } from "expo-router";

import { AccountantNoAccess } from "@/features/finance/accountant/AccountantFinanceRoutes";
import { useFinance } from "@/features/finance/context";
import { PaymentsScreen } from "@/features/finance/screens/PaymentsScreen";

export default function AccountantPaymentsRoute() {
  const { permissions } = useFinance();
  const params = useLocalSearchParams<{ today?: string | string[]; q?: string | string[] }>();
  const today = Array.isArray(params.today) ? params.today[0] : params.today;
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  if (!permissions.canViewPayments) return <AccountantNoAccess />;
  return <PaymentsScreen initialTodayOnly={today === "1"} initialSearch={q ?? ""} />;
}
