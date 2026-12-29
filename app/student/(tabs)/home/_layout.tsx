/**
 * Home tab Stack. The Home root draws its own glass header (lockup, bell,
 * avatar; greeting) over the ambient ground, so its native header is hidden;
 * the notice list and notice detail are pushed inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useGlassPushedScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function StudentHomeStack() {
  const { t } = useTranslation();
  const pushed = useGlassPushedScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.home") }} />
      <Stack.Screen
        name="notices"
        options={{ title: t("student.noticesScreenTitle") }}
      />
      <Stack.Screen
        name="notice-detail"
        options={{ title: t("student.noticeDetailTitle") }}
      />
    </Stack>
  );
}
