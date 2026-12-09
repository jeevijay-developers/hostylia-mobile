/**
 * Theme-resolved colour objects for React Native APIs that cannot take a
 * Uniwind className (ActivityIndicator, placeholderTextColor, Lucide `color`,
 * RefreshControl, SVG fills).
 *
 * Values come from `src/theme/tokens.ts` (the typed mirror of /global.css);
 * do not add hex here. Read them with `useThemeColors()`.
 *
 * Naming: `default` is the soft neutral FILL (class `bg-default`) and
 * `mutedForeground` is secondary TEXT (class `text-muted-foreground`). Soft
 * status fills are the tone keys (`toneSuccessBg`, `toneDangerBg` …) paired
 * with their tone foregrounds (`toneSuccess` …); see `src/theme/status.ts`.
 *
 * The Phase 1 hex sweep (2026-12-07) removed the legacy light-only `colors`
 * export, the `muted`-as-fill alias and the opaque `*Soft` fills.
 */
import { palette, type ColorScheme, type Palette } from "@/theme/tokens";

export type ThemeColors = Palette;

export const lightColors: ThemeColors = palette.light;
export const darkColors: ThemeColors = palette.dark;

export function resolveThemeColors(theme: string | undefined | null): ThemeColors {
  const scheme: ColorScheme = theme === "dark" ? "dark" : "light";
  return palette[scheme];
}
