/**
 * Complaints tab Stack. The list draws its own glass tab header (lockup ·
 * bell · avatar + "Complaints") over the ambient ground, and the
 * new-complaint form draws itself as a glass sheet (it slides up), so both
 * hide the native header. The complaint detail and Categories & help keep
 * the native header. Everything is pushed inside the tab so the tab bar
 * returns on Back.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useScrollEdgeScreenOptions } from "@/features/shell/header";

/** A deep link straight to a complaint still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentComplaintsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.complaintsTitle") }} />
      <Stack.Screen
        name="new"
        options={{ headerShown: false, animation: "slide_from_bottom", title: t("complaints.form.title") }}
      />
      <Stack.Screen name="detail" options={{ ...scrollEdge, title: t("complaints.detail.title") }} />
      <Stack.Screen name="help" options={{ ...scrollEdge, title: t("complaints.help.title") }} />
    </Stack>
  );
}
