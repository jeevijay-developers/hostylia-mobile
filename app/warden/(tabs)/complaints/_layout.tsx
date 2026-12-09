/**
 * Complaints tab Stack. The root has a fixed toolbar (search and filters) above
 * its list, so it uses the opaque inline header (avatar · Complaints · bell);
 * one complaint pushes inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useWardenTabRootOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function WardenComplaintsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useWardenTabRootOptions(t("warden.complaints"), "inline");
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="detail" options={{ title: t("staffComplaints.detail.title") }} />
    </Stack>
  );
}
