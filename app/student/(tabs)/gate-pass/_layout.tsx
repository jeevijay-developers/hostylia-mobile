/**
 * Gate Pass tab Stack. Both screens draw their own glass header over the
 * ambient ground (the list: lockup · bell · avatar + "Gate Pass"; the
 * detail: glass back button + title), so the native header is hidden. The
 * detail is pushed inside the tab so Back returns to the list.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useGlassPushedScreenOptions } from "@/features/shell/header";

/** A deep link straight to a pass still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function StudentGatePassStack() {
  const { t } = useTranslation();
  const pushed = useGlassPushedScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.gatePassTitle") }} />
      <Stack.Screen name="detail" options={{ headerShown: false, title: t("gatePass.detail.title") }} />
    </Stack>
  );
}
