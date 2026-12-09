/**
 * Parent shell (V2-PLAN §3/§4):
 *   RoleShellGate (workspace resolved before any tab mounts)
 *     → ParentScopeProvider (linked children of this hostel, the persisted
 *       selected child, cache clearing on switch, notification `?child=`)
 *     → outer native Stack: the NativeTabs `(tabs)`, My profile (`profile`,
 *       `profile-edit`, pushed above the tabs) and the form sheets Profile &
 *       Settings (`settings`), child switcher (`switch-child`) and Emergency
 *       contact (`emergency-contact`); they read the scope too.
 * URLs are real segments (`/parent/home`, `/parent/fees`, …).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { ParentScopeProvider } from "@/features/parent/scope";
import { useInlineScreenOptions, useProfileSheetOptions } from "@/features/shell/header";
import { RoleShellGate } from "@/features/shell/RoleShellGate";

/** Deep links into a tab or above it still get the tabs underneath. */
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function ParentLayout() {
  return (
    <RoleShellGate role="PARENT">
      {() => (
        <ParentScopeProvider>
          <ParentStack />
        </ParentScopeProvider>
      )}
    </RoleShellGate>
  );
}

function ParentStack() {
  const { t } = useTranslation();
  const screenOptions = useInlineScreenOptions();
  const sheetOptions = useProfileSheetOptions();
  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ title: t("parentProfile.title") }} />
      <Stack.Screen name="profile-edit" options={{ title: t("parentProfile.editTitle") }} />
      <Stack.Screen name="settings" options={{ ...sheetOptions, title: t("account.title") }} />
      <Stack.Screen
        name="switch-child"
        options={{ ...sheetOptions, sheetAllowedDetents: [0.5, 1], title: t("parentScope.switcher.title") }}
      />
      <Stack.Screen name="emergency-contact" options={{ ...sheetOptions, title: t("parentContacts.title") }} />
    </Stack>
  );
}
