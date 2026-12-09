/**
 * Gate tab Stack. The root has a fixed toolbar (segments, search) above its
 * list, so it uses the opaque inline header (avatar · Gate · bell); one gate
 * pass pushes inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useWardenTabRootOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function WardenGateStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useWardenTabRootOptions(t("warden.gate"), "inline");
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="pass" options={{ title: t("staffGate.detail.title") }} />
    </Stack>
  );
}
