/** Mess tab Stack: native large-title header (avatar · title · bell). */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useStudentTabRootOptions } from "@/features/shell/header";

export default function StudentMessStack() {
  const { t } = useTranslation();
  const root = useStudentTabRootOptions(t("student.messTitle"));
  return (
    <Stack>
      <Stack.Screen name="index" options={root} />
    </Stack>
  );
}
