/**
 * Students tab Stack. The root has a fixed search/sort toolbar above its
 * list, so it uses the opaque inline header (avatar · Students · bell);
 * student detail and edit push inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useWardenTabRootOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function WardenStudentsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useWardenTabRootOptions(t("warden.students"), "inline");
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="student-detail" options={{ title: t("warden.studentDetail.title") }} />
      <Stack.Screen name="student-edit" options={{ title: t("warden.studentDetail.editTitle") }} />
    </Stack>
  );
}
