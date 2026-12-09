/**
 * Attendance tab Stack. The root has a fixed toolbar (draft bar, day picker,
 * search) above its list, so it uses the opaque inline header (avatar ·
 * Attendance · bell); the leave requests screen pushes inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useWardenTabRootOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function WardenAttendanceStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useWardenTabRootOptions(t("warden.attendance"), "inline");
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="leave" options={{ title: t("staffLeave.title") }} />
    </Stack>
  );
}
