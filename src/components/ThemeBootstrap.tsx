import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { clearLegacyLanguagePreference } from "@/i18n/preference";
import { releaseSplash } from "@/lib/splash";
import { initThemePreference } from "@/theme/preference";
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
 * Restores the persisted theme (light | dark | system) before anything renders.
 * The native splash is held (src/lib/splash.ts) until it is applied, so a saved
 * override never flashes the OS scheme. The app is English only (D-EN), so the
 * legacy saved-language key is just deleted, off the critical path.
 */
export function ThemeBootstrap({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        void clearLegacyLanguagePreference();
        await initThemePreference();
      } finally {
        if (!cancelled) setReady(true);
        releaseSplash("boot");
      }
    })();
    return () => {
      cancelled = true;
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
