import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/**
 * iOS "Reduce Transparency" (Settings → Accessibility → Display & Text Size).
 * When on, glass and blur fall back to an opaque tonal surface. Always false
 * on Android / web, which have no such setting.
 */
export function useReduceTransparency(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let active = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((value) => {
        if (active) setEnabled(value);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceTransparencyChanged", (value) => {
      setEnabled(value);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  return enabled;
}

/** Minimum touch target in pt (Apple HIG). Re-exported for primitives. */
export { MIN_TOUCH_TARGET } from "@/theme/tokens";
