import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Space reserved above the fixed bottom tab bar (incl. raised Attendance FAB). Matches web `pb-24`. */
export function useWardenTabBarInset(extra = 0) {
  const insets = useSafeAreaInsets();
  return 96 + Math.max(insets.bottom, 8) + extra;
}
