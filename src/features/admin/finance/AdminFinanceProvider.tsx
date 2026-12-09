/**
 * The Hostel Admin side of the role-agnostic finance views: scope (tenant +
 * active property, from the admin shell), full permissions (each action is
 * still re-checked server-side), where each finance intent leads inside the
 * admin tabs, and the matching web pages for hand-offs (web /admin/finance/*).
 *
 * - Finance screens push inside the Finance tab Stack.
 * - Refunds live in Approvals → Refunds (the maker-checker queue), one refund
 *   in the Approvals Stack; a resident opens in the Students Stack.
 */
import { useRouter } from "expo-router";
import { useMemo, type ReactNode } from "react";

import { ADMIN_FINANCE_PERMISSIONS } from "@/features/finance/access";
import { FinanceProvider, type FinanceContextValue } from "@/features/finance/context";
import { useStaffScope } from "@/features/staff/staff-scope";
import { adminStack, adminTab } from "@/lib/routes";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useShellNavigate } from "@/lib/shell-navigation";

export const ADMIN_FINANCE_WEB = {
  home: `${WEB_APP_ORIGIN}/admin/finance`,
  invoices: `${WEB_APP_ORIGIN}/admin/finance/invoices`,
  payments: `${WEB_APP_ORIGIN}/admin/finance/payments`,
  revenue: `${WEB_APP_ORIGIN}/admin/finance/pnl`,
  refunds: `${WEB_APP_ORIGIN}/admin/finance/pnl`,
  feePlans: `${WEB_APP_ORIGIN}/admin/finance/fee-plans`,
  // Web has no admin deposit-ledger page: the finance workspace is the closest.
  depositLedger: `${WEB_APP_ORIGIN}/admin/finance`,
} as const;

export function AdminFinanceProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const { tenantId, propertyId } = useStaffScope();

  const value = useMemo<FinanceContextValue>(
    () => ({
      scope: { tenantId, propertyId },
      noProperty: "pick",
      permissions: ADMIN_FINANCE_PERMISSIONS,
      web: ADMIN_FINANCE_WEB,
      nav: {
        toHome: () => shellNavigate(adminTab.finance),
        toInvoices: (params) =>
          router.push({ pathname: adminStack.financeInvoices, params: params?.status ? { status: params.status } : {} }),
        toInvoice: (id) => router.push({ pathname: adminStack.financeInvoiceDetail, params: { id } }),
        toPayments: (params) => router.push({ pathname: adminStack.financePayments, params: params?.today ? { today: "1" } : {} }),
        toPayment: (id) => router.push({ pathname: adminStack.financePaymentDetail, params: { id } }),
        toDues: (params) => router.push({ pathname: adminStack.financeDues, params: params?.pick ? { pick: "1" } : {} }),
        toRevenue: () => router.push(adminStack.financeRevenue),
        toDepositLedger: (params) =>
          router.push({ pathname: adminStack.financeDepositLedger, params: params?.studentId ? { studentId: params.studentId } : {} }),
        toRefunds: () => shellNavigate({ pathname: adminTab.approvals, params: { segment: "refunds" } }),
        toRefund: (id) => router.push({ pathname: adminStack.refundDetail, params: { id } }),
        toStudent: ({ id, name }) => router.push({ pathname: adminStack.studentDetail, params: { id, name } }),
      },
    }),
    [propertyId, router, shellNavigate, tenantId],
  );

  return <FinanceProvider value={value}>{children}</FinanceProvider>;
}
