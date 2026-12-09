/**
 * Admin Finance home (`/admin/finance`, V3 tier B, Phase 4): KPIs, record
 * cash (B12), collections trend, sections, recent transactions and the
 * oldest dues. Read-only otherwise; "collections only, not P&L".
 */
import { FinanceHomeScreen } from "@/features/finance/screens/FinanceHomeScreen";

export default function AdminFinanceRoute() {
  return <FinanceHomeScreen />;
}
