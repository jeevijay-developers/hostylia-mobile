import { useEffect, useState } from "react";

import { initThemePreference } from "@/theme/preference";

/**
 * Restores persisted Uniwind theme (light | dark | system) on launch.
 * Renders children immediately; theme applies as soon as SecureStore resolves.
 */
export function ThemeBootstrap({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await initThemePreference();
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Always render children so auth routing is not blocked; theme swaps in when ready.
  void ready;
  return <>{children}</>;
}
