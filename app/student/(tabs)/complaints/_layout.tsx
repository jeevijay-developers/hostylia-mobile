/**
 * Complaints tab Stack: native large-title header (avatar · title · bell) on
 * the list; the new-complaint form, the complaint detail and Categories &
 * help are pushed inside the tab so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useScrollEdgeScreenOptions,
  useStudentTabRootOptions,
} from "@/features/shell/header";

/** A deep link straight to a complaint still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentComplaintsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useStudentTabRootOptions(t("student.complaintsTitle"));
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="new" options={{ ...scrollEdge, title: t("complaints.form.title") }} />
      <Stack.Screen name="detail" options={{ ...scrollEdge, title: t("complaints.detail.title") }} />
      <Stack.Screen name="help" options={{ ...scrollEdge, title: t("complaints.help.title") }} />
    </Stack>
  );
}
