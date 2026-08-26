import { useUniwind } from "uniwind";

/** Light lockup (white wordmark) — use on dark backgrounds. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const LOGO_ON_DARK = require("../../assets/brand/hostylia-logo-on-dark.png") as number;

/** Dark lockup (navy wordmark) — use on light backgrounds. */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const LOGO_ON_LIGHT = require("../../assets/brand/hostylia-logo-on-light.png") as number;

export const LOGO_ON_DARK_ASPECT = 1001 / 393;
export const LOGO_ON_LIGHT_ASPECT = 1008 / 352;

/** Light UI → dark logo; dark UI → light logo. Follows Uniwind theme. */
export function useThemedBrandLogo() {
  const { theme } = useUniwind();
  const isDark = theme === "dark";
  return {
    isDark,
    source: isDark ? LOGO_ON_DARK : LOGO_ON_LIGHT,
    aspect: isDark ? LOGO_ON_DARK_ASPECT : LOGO_ON_LIGHT_ASPECT,
  };
}
