import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Bottom padding so scroll content clears the floating warden tab bar + raised Attendance FAB. */
export function useWardenTabBarInset(extra = 0) {
  const insets = useSafeAreaInsets();
  return 108 + Math.max(insets.bottom, 10) + extra;
}
