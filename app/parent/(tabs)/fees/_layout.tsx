/**
 * Parent Fees tab Stack: large-title header (avatar · Fees · bell) on the
 * overview; the selected child's invoice, payments / receipts and one
 * receipt push inside the tab (`/parent/fees/invoice?id=`, `payments`,
 * `receipt?id=`), so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useParentTabRootOptions,
  useScrollEdgeScreenOptions,
} from "@/features/shell/header";

/** A notification straight to an invoice / receipt still gets the overview underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function ParentFeesStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useParentTabRootOptions(t("parent.nav.fees"));
  // Every pushed fees screen keeps all its states inside one auto-inset scroll view.
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="invoice" options={{ ...scrollEdge, title: t("fees.detail.title") }} />
      <Stack.Screen name="payments" options={{ ...scrollEdge, title: t("fees.payments.title") }} />
      <Stack.Screen name="receipt" options={{ ...scrollEdge, title: t("fees.receipt.title") }} />
    </Stack>
  );
}
