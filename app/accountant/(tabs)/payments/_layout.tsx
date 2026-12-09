/**
 * Accountant Payments tab Stack (V2-PLAN §4, read-only portal): the tab root
 * uses the inline header (avatar · Payments · bell) because the list keeps its
 * search bar fixed; a payment, its invoice and its refunds push inside the tab, so
 * Back returns here.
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

export default function AccountantPaymentsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAccountantTabRootOptions(t("shell.accountant.payments"), "inline");
  return (
    <AccountantFinanceProvider tab="payments">
      <Stack screenOptions={pushed}>
        <Stack.Screen name="index" options={root} />
        <Stack.Screen name="payment-detail" options={{ title: t("finance.paymentDetail.title") }} />
        <Stack.Screen name="invoice-detail" options={{ title: t("fees.detail.title") }} />
        <Stack.Screen name="refund-detail" options={{ title: t("refundsAdmin.detail.title") }} />
        <Stack.Screen name="student-detail" options={{ title: t("accountantStudents.detail.title") }} />
      </Stack>
    </AccountantFinanceProvider>
  );
}
