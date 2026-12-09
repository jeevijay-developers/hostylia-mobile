/**
 * Fees tab Stack: native large-title header (avatar · title · bell) on the
 * list; invoice, payments, receipt and refund screens pushed inside the tab
 * so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useScrollEdgeScreenOptions,
  useStudentTabRootOptions,
} from "@/features/shell/header";

/** A deep link straight to an invoice / receipt / refund still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentFeesStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useStudentTabRootOptions(t("student.feesTitle"));
  // Every pushed fees screen keeps all its states inside one auto-inset scroll view.
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="invoice" options={{ ...scrollEdge, title: t("fees.detail.title") }} />
      <Stack.Screen name="payments" options={{ ...scrollEdge, title: t("fees.payments.title") }} />
      <Stack.Screen name="receipt" options={{ ...scrollEdge, title: t("fees.receipt.title") }} />
      <Stack.Screen name="refunds" options={{ ...scrollEdge, title: t("fees.refunds.title") }} />
      <Stack.Screen name="refund" options={{ ...scrollEdge, title: t("fees.refunds.detailTitle") }} />
    </Stack>
  );
}
