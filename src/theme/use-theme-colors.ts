import { useUniwind } from "uniwind";

import { resolveThemeColors, type ThemeColors } from "@/theme/colors";

/** Theme-resolved semantic colors for native-only props (icons, spinners, placeholders). */
export function useThemeColors(): ThemeColors {
  const { theme } = useUniwind();
  return resolveThemeColors(theme);
}
