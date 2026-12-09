/**
 * Admin Dashboard tab Stack: native large-title header
 * (avatar · Dashboard · property pill · bell).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAdminTabRootOptions } from "@/features/shell/header";

export default function AdminDashboardStack() {
  const { t } = useTranslation();
  const root = useAdminTabRootOptions(t("shell.admin.dashboard"));
  return (
    <Stack>
      <Stack.Screen name="index" options={root} />
    </Stack>
  );
}
