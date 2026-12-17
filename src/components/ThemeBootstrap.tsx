import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { clearLegacyLanguagePreference } from "@/i18n/preference";
import { releaseSplash } from "@/lib/splash";
import { applyThemePreference, loadThemePreference, type AppThemePreference } from "@/theme/preference";
import { palette } from "@/theme/tokens";
import { useColorSchemeName } from "@/theme/use-theme-colors";

/**
 * Keeps the native root view (behind stack/formSheet transitions, keyboard
 * resize and tab switches) on the resolved scheme's canvas. Follows the
 * in-app override and, with "system", OS appearance changes (Uniwind).
 */
function SystemBackground() {
  const scheme = useColorSchemeName();
  useEffect(() => {
    if (Platform.OS === "web") return;
    void SystemUI.setBackgroundColorAsync(palette[scheme].background).catch(() => undefined);
  }, [scheme]);
  return null;
}

/**
 * Restores the saved theme before mounting the app. If device storage stalls,
 * start with the OS theme while the startup screen is still visible.
 */
export function ThemeBootstrap({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let settled = false;
    function finish(preference: AppThemePreference) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        applyThemePreference(preference);
      } catch {
        // Keep the current theme if the platform cannot apply the preference.
      } finally {
        setReady(true);
        releaseSplash("boot");
      }
    }
    const timer = setTimeout(() => finish("system"), 1500);
    void clearLegacyLanguagePreference();
    void loadThemePreference().then(finish, () => finish("system"));
    return () => {
      settled = true;
      clearTimeout(timer);
    };
  }, []);

  if (!ready) return null;
  return (
    <>
      <SystemBackground />
      {children}
    </>
  );
}
