import { useCallback, useEffect, useState } from "react";
import { useUniwind } from "uniwind";

import {
  loadThemePreference,
  setThemePreference,
  type AppThemePreference,
} from "@/theme/preference";

export function useThemePreference() {
  const { theme, hasAdaptiveThemes } = useUniwind();
  const [preference, setPreference] = useState<AppThemePreference>("system");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = await loadThemePreference();
      if (!cancelled) {
        setPreference(stored);
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const activePreference: AppThemePreference = hasAdaptiveThemes
    ? "system"
    : theme === "dark"
      ? "dark"
      : "light";

  const setPreferenceAndPersist = useCallback(async (next: AppThemePreference) => {
    setPreference(next);
    await setThemePreference(next);
  }, []);

  return {
    preference: loaded ? preference : activePreference,
    resolvedTheme: theme === "dark" ? "dark" : "light",
    hasAdaptiveThemes,
    setPreference: setPreferenceAndPersist,
  };
}
