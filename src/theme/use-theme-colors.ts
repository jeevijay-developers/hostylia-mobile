import { useCSSVariable, useUniwind } from "uniwind";

import { resolveThemeColors, type ThemeColors } from "@/theme/colors";
import { useOnGlass } from "@/theme/glass-ground";
import { resolveToneColors, type StatusTone, type ToneColors } from "@/theme/status";
import {
  brandGradient,
  glassUi,
  navColors,
  palette,
  type ColorScheme,
  type GlassUiColors,
  type NavColors,
  type PaletteKey,
} from "@/theme/tokens";

/**
 * The resolved scheme actually on screen: the in-app override (light/dark)
 * or, with "system", the OS appearance. Driven by Uniwind, which
 * `applyThemePreference` keeps in step with `Appearance`.
 */
export function useColorSchemeName(): ColorScheme {
  const { theme } = useUniwind();
  return theme === "dark" ? "dark" : "light";
}

/** Theme-resolved semantic colours for native-only props (icons, spinners, placeholders). */
export function useThemeColors(): ThemeColors {
  const { theme } = useUniwind();
  return resolveThemeColors(theme);
}

/** NativeTabs / Stack header / StatusBar colours for the current scheme. */
export function useNavColors(): NavColors {
  return navColors[useColorSchemeName()];
}

/** Hex values of a status tone for the current scheme (icon colour, SF Symbol tint). */
export function useToneColors(tone: StatusTone): ToneColors {
  return resolveToneColors(tone, useColorSchemeName());
}

/** Brand gradient stops for the current scheme (brand mark + occupancy visual only). */
export function useBrandGradient(): readonly [string, string] {
  return brandGradient[useColorSchemeName()];
}

/** Liquid Glass shell colours (startup, student Home, glass tab bar). */
export function useGlassUi(): GlassUiColors {
  return glassUi[useColorSchemeName()];
}

function toKebab(key: string): string {
  return key.replace(/([a-z])([A-Z0-9])/g, "$1-$2").toLowerCase();
}

/** The palette roles that have a glass counterpart (icons and lines on the ambient ground). */
const GLASS_ROLE: Partial<Record<PaletteKey, keyof GlassUiColors>> = {
  primary: "accentInk",
  foreground: "ink",
  mutedForeground: "inkSecondary",
  destructive: "dangerInk",
  border: "divider",
  separator: "divider",
};

/**
 * One palette colour read live from the Uniwind CSS variable
 * (`--color-<kebab-key>`), so it also follows `ScopedTheme` and runtime
 * `Uniwind.updateCSSVariables`. Falls back to the token map when the
 * variable is unavailable (e.g. raw-only HeroUI keys like `field`). On the
 * glass ground, text and line roles return the glass colour instead.
 */
export function useCSSColor(key: PaletteKey): string {
  const value = useCSSVariable(`--color-${toKebab(key)}`);
  const scheme = useColorSchemeName();
  const glassRole = useOnGlass() ? GLASS_ROLE[key] : undefined;
  if (glassRole) return glassUi[scheme][glassRole];
  return typeof value === "string" && value.length > 0 ? value : palette[scheme][key];
}
