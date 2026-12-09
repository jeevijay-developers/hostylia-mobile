/**
 * Accountant Dashboard tab Stack (V2-PLAN §4, read-only portal): native
 * large-title header (avatar · Dashboard · bell) on the tab root. An
 * invoice, a payment or a refund (from the KPIs, the refunds card and the
 * recent lists) pushes inside the tab with the inline header, so Back
 * returns here. The Profile & Settings rows (Deposit ledger, Reports, Fee
 * plans; all read-only) open here too, as does a resident's finance view.
 *
 * `AccountantFinanceProvider` hands the role-agnostic finance screens
 * (src/features/finance) the accountant's scope, read-only permissions,
 * in-tab routes and /accountant/* web pages.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { AccountantFinanceProvider } from "@/features/finance/accountant/AccountantFinanceProvider";
import { useAccountantTabRootOptions, useInlineScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function AccountantDashboardStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAccountantTabRootOptions(t("shell.accountant.dashboard"));
  return (
    <AccountantFinanceProvider tab="dashboard">
      <Stack screenOptions={pushed}>
        <Stack.Screen name="index" options={root} />
        <Stack.Screen name="invoice-detail" options={{ title: t("fees.detail.title") }} />
        <Stack.Screen name="payment-detail" options={{ title: t("finance.paymentDetail.title") }} />
        <Stack.Screen name="refund-detail" options={{ title: t("refundsAdmin.detail.title") }} />
        <Stack.Screen name="student-detail" options={{ title: t("accountantStudents.detail.title") }} />
        <Stack.Screen name="deposit-ledger" options={{ title: t("finance.ledger.title") }} />
        <Stack.Screen name="reports" options={{ title: t("accountantReports.title") }} />
        <Stack.Screen name="fee-plans" options={{ title: t("finance.feePlans.title") }} />
      </Stack>
    </AccountantFinanceProvider>
  );
}
