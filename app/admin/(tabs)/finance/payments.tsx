/**
 * Admin payments (`/admin/finance/payments`): the role-agnostic finance list.
 * `?today=1` = today's successful payments; `?q=` = initial search (a
 * PAYMENT_RECEIPT notification carries the payment number, not the id).
 */
import { useLocalSearchParams } from "expo-router";

import { PaymentsScreen } from "@/features/finance/screens/PaymentsScreen";

export default function AdminPaymentsRoute() {
  const params = useLocalSearchParams<{ today?: string | string[]; q?: string | string[] }>();
  const today = Array.isArray(params.today) ? params.today[0] : params.today;
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  return <PaymentsScreen initialTodayOnly={today === "1"} initialSearch={q ?? ""} />;
}
