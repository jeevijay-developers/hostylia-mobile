import { useUniwind } from "uniwind";

/**
 * Hostylia lockup (H mark + "SMART RESIDENTIAL MANAGEMENT"), cut from the
 * approved 2026-12 mockups: navy wordmark for light grounds (`LOCKUP_LIGHT`),
 * white wordmark for dark grounds (`LOCKUP_DARK`). Render it through
 * `BrandLockup` (`@/design`), which keeps both decoded for theme switches.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const LOCKUP_LIGHT = require("../../assets/brand/hostylia-lockup-light.png") as number;
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const LOCKUP_DARK = require("../../assets/brand/hostylia-lockup-dark.png") as number;
export const LOCKUP_LIGHT_ASPECT = 645 / 209;
export const LOCKUP_DARK_ASPECT = 644 / 210;

/** The lockup for the current theme: light UI → navy wordmark; dark UI → white. Follows Uniwind. */
export function useThemedBrandLogo() {
  const { theme } = useUniwind();
  const isDark = theme === "dark";
  return {
    isDark,
    source: isDark ? LOCKUP_DARK : LOCKUP_LIGHT,
    aspect: isDark ? LOCKUP_DARK_ASPECT : LOCKUP_LIGHT_ASPECT,
  };
}
