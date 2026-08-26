import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Bottom padding so scroll content clears the floating student tab bar + raised Gate Pass FAB. */
export function useStudentTabBarInset(extra = 0) {
  const insets = useSafeAreaInsets();
  return 108 + Math.max(insets.bottom, 10) + extra;
}
