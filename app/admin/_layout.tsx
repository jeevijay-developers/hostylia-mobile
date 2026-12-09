/**
 * Hostel Admin shell (V2-PLAN §3/§4, V3/V4):
 *   RoleShellGate (workspace + permissions resolved before any tab mounts)
 *     → AdminPropertyProvider (active property resolved before the tabs mount;
 *       provides the admin StaffScope so the warden modules work here)
 *     → outer native Stack: the NativeTabs `(tabs)`, the Profile & Settings
 *       form sheet (`settings`) and the property switcher form sheet.
 * URLs are real segments (`/admin/dashboard`, `/admin/operations/...`).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { AdminPropertyProvider } from "@/features/shell/admin-property";
import { useInlineScreenOptions, useProfileSheetOptions } from "@/features/shell/header";
import { RoleShellGate, ShellError, ShellLoading } from "@/features/shell/RoleShellGate";

/** Deep links into a tab or above it still get the tabs underneath. */
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function AdminLayout() {
  return (
    <RoleShellGate role="HOSTEL_ADMIN">
      {() => (
        <AdminPropertyProvider
          loading={<ShellLoading />}
          error={(retry) => <ShellError onRetry={retry} />}
        >
          <AdminStack />
        </AdminPropertyProvider>
      )}
    </RoleShellGate>
  );
}

function AdminStack() {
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
      <Stack.Screen
        name="switch-property"
        options={{
          title: t("shell.property.switchTitle"),
          presentation: "formSheet",
          sheetAllowedDetents: [0.5, 1],
          sheetGrabberVisible: true,
          headerShown: false,
        }}
      />
    </Stack>
  );
}
