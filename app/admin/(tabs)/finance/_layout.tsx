/**
 * Admin Finance tab Stack (V3 tier B, Phase 4): native large-title header
 * (avatar · Finance · property pill · bell) on the Finance home; invoices,
 * payments, outstanding dues, Revenue & Collections and the deposit ledger
 * push inside the tab with the inline header.
 *
 * `AdminFinanceProvider` hands the role-agnostic finance screens
 * (src/features/finance) their admin scope, permissions, routes and web
 * hand-off pages; the Accountant portal mounts the same screens with its own.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { AdminFinanceProvider } from "@/features/admin/finance/AdminFinanceProvider";
import { useAdminTabRootOptions, useInlineScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function AdminFinanceStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAdminTabRootOptions(t("shell.admin.finance"));
  return (
    <AdminFinanceProvider>
      <Stack screenOptions={pushed}>
        <Stack.Screen name="index" options={root} />
        <Stack.Screen name="invoices" options={{ title: t("finance.invoices.title") }} />
        <Stack.Screen name="invoice-detail" options={{ title: t("fees.detail.title") }} />
        <Stack.Screen name="payments" options={{ title: t("finance.payments.title") }} />
        <Stack.Screen name="payment-detail" options={{ title: t("finance.paymentDetail.title") }} />
        <Stack.Screen name="dues" options={{ title: t("finance.dues.screenTitle") }} />
        <Stack.Screen name="revenue" options={{ title: t("finance.revenue.title") }} />
        <Stack.Screen name="deposit-ledger" options={{ title: t("finance.ledger.title") }} />
      </Stack>
    </AdminFinanceProvider>
  );
}
