/**
 * Complaints tab Stack. The list draws its own glass tab header (lockup ·
 * bell · avatar + "Complaints") over the ambient ground, and the
 * new-complaint form draws itself as a glass sheet, so both
 * hide the native header. The complaint detail and Categories & help keep
 * the native header. Everything is pushed inside the tab so the tab bar
 * returns on Back.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useGlassPushedScreenOptions } from "@/features/shell/header";

/** A deep link straight to a complaint still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentComplaintsStack() {
  const { t } = useTranslation();
  const pushed = useGlassPushedScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.complaintsTitle") }} />
      <Stack.Screen
        name="new"
        options={{ headerShown: false, title: t("complaints.form.title") }}
      />
      <Stack.Screen name="detail" options={{ title: t("complaints.detail.title") }} />
      <Stack.Screen name="help" options={{ title: t("complaints.help.title") }} />
    </Stack>
  );
}
