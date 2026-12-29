/**
 * Fees tab Stack. The Fees root draws its own glass header (lockup · bell ·
 * avatar; "Fees") over the ambient ground, so its native header is hidden;
 * invoice, payments, receipt and refund screens are pushed inside the tab
 * (native header, ambient ground) so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useGlassPushedScreenOptions } from "@/features/shell/header";

/** A deep link straight to an invoice / receipt / refund still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentFeesStack() {
  const { t } = useTranslation();
  const pushed = useGlassPushedScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.feesTitle") }} />
      <Stack.Screen name="invoice" options={{ title: t("fees.detail.title") }} />
      <Stack.Screen name="payments" options={{ title: t("fees.payments.title") }} />
      <Stack.Screen name="receipt" options={{ title: t("fees.receipt.title") }} />
      <Stack.Screen name="refunds" options={{ title: t("fees.refunds.title") }} />
      <Stack.Screen name="refund" options={{ title: t("fees.refunds.detailTitle") }} />
    </Stack>
  );
}
