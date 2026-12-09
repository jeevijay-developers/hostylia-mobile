/**
 * Accountant Students tab Stack (V2-PLAN §4, read-only portal): native
 * large-title header (avatar · Students · bell) on the finance student list;
 * a resident's finance view, their invoices, payments, refunds and deposit
 * ledger push inside the tab with the inline header, so Back returns here.
 *
 * `AccountantFinanceProvider` hands the screens the accountant's scope,
 * read-only permissions, in-tab routes and /accountant/* web pages.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { AccountantFinanceProvider } from "@/features/finance/accountant/AccountantFinanceProvider";
import { useAccountantTabRootOptions, useInlineScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function AccountantStudentsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAccountantTabRootOptions(t("shell.accountant.students"));
  return (
    <AccountantFinanceProvider tab="students">
      <Stack screenOptions={pushed}>
        <Stack.Screen name="index" options={root} />
        <Stack.Screen name="student-detail" options={{ title: t("accountantStudents.detail.title") }} />
        <Stack.Screen name="invoice-detail" options={{ title: t("fees.detail.title") }} />
        <Stack.Screen name="payment-detail" options={{ title: t("finance.paymentDetail.title") }} />
        <Stack.Screen name="refund-detail" options={{ title: t("refundsAdmin.detail.title") }} />
        <Stack.Screen name="deposit-ledger" options={{ title: t("finance.ledger.title") }} />
      </Stack>
    </AccountantFinanceProvider>
  );
}
