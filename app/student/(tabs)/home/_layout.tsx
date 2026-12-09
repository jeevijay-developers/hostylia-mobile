/**
 * Home tab Stack: native large-title header (avatar · Home · bell), with the
 * notice list and notice detail pushed inside the tab so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useScrollEdgeScreenOptions,
  useStudentTabRootOptions,
} from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function StudentHomeStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useStudentTabRootOptions(t("student.home"));
  // Both pushed screens keep every state inside one auto-inset scroll view.
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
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
