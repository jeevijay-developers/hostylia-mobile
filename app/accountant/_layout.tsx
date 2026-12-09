/**
 * Accountant shell (V2-PLAN §3/§4, V1: read-only portal):
 *   RoleShellGate (workspace + permissions resolved before any tab mounts)
 *     → outer native Stack: the NativeTabs `(tabs)` plus the Profile &
 *       Settings form sheet (`settings`).
 * URLs are real segments (`/accountant/dashboard`, …).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useProfileSheetOptions } from "@/features/shell/header";
import { RoleShellGate } from "@/features/shell/RoleShellGate";

/** Deep links into a tab or above it still get the tabs underneath. */
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function AccountantLayout() {
  return <RoleShellGate role="ACCOUNTANT">{() => <AccountantStack />}</RoleShellGate>;
}

function AccountantStack() {
  const { t } = useTranslation();
  const screenOptions = useInlineScreenOptions();
  const sheetOptions = useProfileSheetOptions();
  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ title: t("staffProfile.myProfile") }} />
      <Stack.Screen name="profile-edit" options={{ title: t("warden.profile.edit") }} />
      <Stack.Screen
        name="settings"
        options={{ ...sheetOptions, title: t("account.title") }}
      />
    </Stack>
  );
}
