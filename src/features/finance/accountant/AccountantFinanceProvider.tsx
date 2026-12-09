/**
 * The Accountant side of the role-agnostic finance views (V2-PLAN §4 / §7
 * Phase 4 item 7; V1: the mobile Accountant portal is READ-ONLY).
 *
 * - scope: the workspace's tenant + property. An accountant's property comes
 *   from their own role assignment (web useAccountantProperty); there is no
 *   property switcher. No property = "No property assigned yet".
 * - permissions: `accountantFinancePermissions(can, true)`. `can` is the
 *   Phase 0 resolver (explicit bag value wins, finance keys default true,
 *   write keys always false on mobile), so nothing here records cash,
 *   approves, exports invoice lists or hands off to web management; PDFs
 *   leave out the resident's contact details (S3). A resident opens the
 *   finance-only student view (students.ts: name, admission number, stay
 *   terms, invoices, payments, deposit; never contact, guardian or KYC data).
 * - nav: details push INSIDE the tab that opened them (`tab`), so Back
 *   returns to the list / dashboard the user came from. Lists live in their
 *   own tabs; "outstanding dues" is the Invoices tab filtered to anything
 *   still owed (web accountant has no separate dues page), and Revenue opens
 *   the Dashboard's collection performance. The deposit ledger lives in the
 *   Students and Dashboard Stacks (Profile & Settings opens the latter).
 * - web: the matching /accountant/* pages for "Continue on web".
 */
import { useRouter } from "expo-router";
import { useMemo, type ReactNode } from "react";

import { accountantFinancePermissions } from "@/features/finance/access";
import { FinanceProvider, type FinanceContextValue } from "@/features/finance/context";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { accountantStack, accountantTab } from "@/lib/routes";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useShellNavigate } from "@/lib/shell-navigation";

/** The accountant tabs that mount finance screens (each registers its reachable details). */
export type AccountantFinanceTab = "dashboard" | "students" | "payments" | "invoices" | "refunds";

export const ACCOUNTANT_FINANCE_WEB = {
  home: `${WEB_APP_ORIGIN}/accountant/dashboard`,
  invoices: `${WEB_APP_ORIGIN}/accountant/invoices`,
  payments: `${WEB_APP_ORIGIN}/accountant/payments`,
  // Web accountants read collection performance on their dashboard (Reports needs reports_view).
  revenue: `${WEB_APP_ORIGIN}/accountant/dashboard`,
  reports: `${WEB_APP_ORIGIN}/accountant/reports`,
  students: `${WEB_APP_ORIGIN}/accountant/students`,
  // Approved gateway refunds are processed there (web canProcess); never from the phone.
  refunds: `${WEB_APP_ORIGIN}/accountant/refunds`,
  feePlans: `${WEB_APP_ORIGIN}/accountant/fee-plans`,
  depositLedger: `${WEB_APP_ORIGIN}/accountant/deposit-ledger`,
} as const;

/** One invoice, inside `tab` (the Refunds tab never reaches one; it falls back to the Invoices tab). */
export function accountantInvoiceDetailPath(tab: AccountantFinanceTab) {
  switch (tab) {
    case "dashboard":
      return accountantStack.dashboardInvoiceDetail;
    case "students":
      return accountantStack.studentsInvoiceDetail;
    case "payments":
      return accountantStack.paymentsInvoiceDetail;
    case "invoices":
    case "refunds":
      return accountantStack.invoicesInvoiceDetail;
  }
}

/** One payment, inside `tab` (Refunds falls back to the Payments tab). */
export function accountantPaymentDetailPath(tab: AccountantFinanceTab) {
  switch (tab) {
    case "dashboard":
      return accountantStack.dashboardPaymentDetail;
    case "students":
      return accountantStack.studentsPaymentDetail;
    case "invoices":
      return accountantStack.invoicesPaymentDetail;
    case "payments":
    case "refunds":
      return accountantStack.paymentsPaymentDetail;
  }
}

/** One refund, inside `tab`. */
export function accountantRefundDetailPath(tab: AccountantFinanceTab) {
  switch (tab) {
    case "dashboard":
      return accountantStack.dashboardRefundDetail;
    case "students":
      return accountantStack.studentsRefundDetail;
    case "payments":
      return accountantStack.paymentsRefundDetail;
    case "invoices":
      return accountantStack.invoicesRefundDetail;
    case "refunds":
      return accountantStack.refundsRefundDetail;
  }
}

/** One resident's finance view, inside `tab`. */
export function accountantStudentDetailPath(tab: AccountantFinanceTab) {
  switch (tab) {
    case "dashboard":
      return accountantStack.dashboardStudentDetail;
    case "students":
      return accountantStack.studentsStudentDetail;
    case "payments":
      return accountantStack.paymentsStudentDetail;
    case "invoices":
      return accountantStack.invoicesStudentDetail;
    case "refunds":
      return accountantStack.refundsStudentDetail;
  }
}

/** The read-only deposit ledger: in the Students tab from a student, else in the Dashboard tab. */
export function accountantDepositLedgerPath(tab: AccountantFinanceTab) {
  return tab === "students" ? accountantStack.studentsDepositLedger : accountantStack.dashboardDepositLedger;
}

/** The root of each finance tab (a detail opened from a notification with nothing to go back to). */
export function accountantTabRoot(tab: AccountantFinanceTab) {
  return accountantTab[tab];
}

export function AccountantFinanceProvider({ tab, children }: { tab: AccountantFinanceTab; children: ReactNode }) {
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const shell = useShellWorkspace();
  const { tenantId, propertyId } = shell.workspace;
  const can = shell.permissions.can;

  const value = useMemo<FinanceContextValue>(
    () => ({
      scope: { tenantId, propertyId },
      noProperty: "unassigned",
      permissions: accountantFinancePermissions(can, true),
      web: ACCOUNTANT_FINANCE_WEB,
      nav: {
        toHome: () => shellNavigate(accountantTab.dashboard),
        toInvoices: (params) =>
          shellNavigate({ pathname: accountantTab.invoices, params: params?.status ? { status: params.status } : {} }),
        toInvoice: (id) => router.push({ pathname: accountantInvoiceDetailPath(tab), params: { id } }),
        toPayments: (params) => shellNavigate({ pathname: accountantTab.payments, params: params?.today ? { today: "1" } : {} }),
        toPayment: (id) => router.push({ pathname: accountantPaymentDetailPath(tab), params: { id } }),
        // Web accountant: "Outstanding" is an invoice filter, not a page.
        toDues: () => shellNavigate({ pathname: accountantTab.invoices, params: { status: "OUTSTANDING" } }),
        toRevenue: () => shellNavigate(accountantTab.dashboard),
        toDepositLedger: (params) =>
          router.push({
            pathname: accountantDepositLedgerPath(tab),
            params: params?.studentId ? { studentId: params.studentId } : {},
          }),
        // Always pass the view: navigate() to a mounted tab keeps stale params otherwise.
        toRefunds: (params) =>
          shellNavigate({ pathname: accountantTab.refunds, params: { view: params?.view ?? "pending" } }),
        toRefund: (id) => router.push({ pathname: accountantRefundDetailPath(tab), params: { id } }),
        toStudent: ({ id, name }) => router.push({ pathname: accountantStudentDetailPath(tab), params: { id, name } }),
      },
    }),
    [can, propertyId, router, shellNavigate, tab, tenantId],
  );

  return <FinanceProvider value={value}>{children}</FinanceProvider>;
}
