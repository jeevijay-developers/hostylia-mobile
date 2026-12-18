/**
 * Home tab Stack. The Home root draws its own glass header (lockup, bell,
 * avatar; greeting) over the ambient ground, so its native header is hidden;
 * the notice list and notice detail are pushed inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useScrollEdgeScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function StudentHomeStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  // Both pushed screens keep every state inside one auto-inset scroll view.
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.home") }} />
      <Stack.Screen
        name="notices"
        options={{ ...scrollEdge, title: t("student.noticesScreenTitle") }}
      />
      <Stack.Screen
        name="notice-detail"
        options={{ ...scrollEdge, title: t("student.noticeDetailTitle") }}
      />
    </Stack>
  );
}
