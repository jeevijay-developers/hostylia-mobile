/**
 * Warden shell (V2-PLAN §3/§4):
 *   RoleShellGate (workspace + permissions resolved before any tab mounts)
 *     → WardenStaffScopeProvider (the warden's property / block / permission
 *       bag as the StaffScope every staff module reads, resolved before the
 *       tabs mount)
 *     → outer native Stack: the NativeTabs `(tabs)` plus screens pushed above
 *       the tabs (profile, profile-edit) and the Profile & Settings form
 *       sheet (`settings`). Change password is a shared root route.
 * URLs are real segments (`/warden/...`), so nothing collides with other roles.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useProfileSheetOptions } from "@/features/shell/header";
import { RoleShellGate, ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { WardenStaffScopeProvider } from "@/features/staff/staff-scope";

/** Deep links into a tab or above it still get the tabs underneath. */
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function WardenLayout() {
  return (
    <RoleShellGate role="WARDEN">
      {() => (
        <WardenStaffScopeProvider
          loading={<ShellLoading />}
          error={(retry) => <ShellError onRetry={retry} />}
        >
          <WardenStack />
        </WardenStaffScopeProvider>
      )}
    </RoleShellGate>
  );
}

function WardenStack() {
  const { t } = useTranslation();
  const screenOptions = useInlineScreenOptions();
  const sheetOptions = useProfileSheetOptions();
  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ title: t("warden.profile.title") }} />
      <Stack.Screen name="profile-edit" options={{ title: t("warden.profile.edit") }} />
      <Stack.Screen
        name="settings"
        options={{ ...sheetOptions, title: t("account.title") }}
      />
    </Stack>
  );
}
