/**
 * Accountant Refunds tab Stack (V2-PLAN §4, read-only portal): native
 * large-title header (avatar · Refunds · bell) on the tab root. A refund
 * and the student's other refunds push inside the tab with the inline
 * header, so Back returns here.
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

export default function AccountantRefundsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAccountantTabRootOptions(t("shell.accountant.refunds"));
  return (
    <AccountantFinanceProvider tab="refunds">
      <Stack screenOptions={pushed}>
        <Stack.Screen name="index" options={root} />
        <Stack.Screen name="refund-detail" options={{ title: t("refundsAdmin.detail.title") }} />
        <Stack.Screen name="student-detail" options={{ title: t("accountantStudents.detail.title") }} />
      </Stack>
    </AccountantFinanceProvider>
  );
}
