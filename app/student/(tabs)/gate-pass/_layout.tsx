/**
 * Gate Pass tab Stack: native large-title header (avatar · title · bell) on
 * the list, and the pass detail pushed inside the tab so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useScrollEdgeScreenOptions,
  useStudentTabRootOptions,
} from "@/features/shell/header";

/** A deep link straight to a pass still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentGatePassStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useStudentTabRootOptions(t("student.gatePassTitle"));
  // The detail keeps every state inside one auto-inset scroll view.
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="detail" options={{ ...scrollEdge, title: t("gatePass.detail.title") }} />
    </Stack>
  );
}
