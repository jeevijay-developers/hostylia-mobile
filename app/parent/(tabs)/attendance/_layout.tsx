/**
 * Parent Attendance tab Stack: large-title header (avatar · Attendance · bell).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useParentTabRootOptions } from "@/features/shell/header";

export default function ParentAttendanceStack() {
  const { t } = useTranslation();
  const root = useParentTabRootOptions(t("parent.nav.attendance"));
  return (
    <Stack>
      <Stack.Screen name="index" options={root} />
    </Stack>
  );
}
