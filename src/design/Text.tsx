import { Text as RNText, type TextProps as RNTextProps } from "react-native";

import { cx } from "@/design/cx";
import {
  headingVariants,
  maxFontScale,
  typeClassName,
  type TypeVariant,
} from "@/theme/typography";
import { useOnGlass } from "@/theme/glass-ground";
import type { GlassUiColors } from "@/theme/tokens";
import { useGlassUi } from "@/theme/use-theme-colors";

/**
 * Text colour roles. Status colours come from tones (`text-tone-*`); pass
 * one of those via `className` together with an icon, never colour alone.
 */
export type TextColor =
  | "default"
  | "muted"
  | "primary"
  | "onPrimary"
  | "destructive"
  | "inherit";

const COLOR_CLASS: Record<TextColor, string> = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  primary: "text-primary",
  onPrimary: "text-primary-foreground",
  destructive: "text-destructive",
  inherit: "",
};

/** The same roles on the ambient glass ground. */
const GLASS_COLOR: Partial<Record<TextColor, keyof GlassUiColors>> = {
  default: "ink",
  muted: "inkSecondary",
  primary: "accentInk",
  destructive: "dangerInk",
};

/** A caller's own text colour class (`text-tone-danger`, not `text-center` or `text-2xl`). */
const HAS_COLOR_CLASS = /(^|\s)text-(foreground|muted|primary|secondary|tone|destructive|success|warning|info|danger|accent|on|white|black)/;

export type TextProps = RNTextProps & {
  /** iOS text style, rendered in the system font. Default `body`. */
  variant?: TypeVariant;
  color?: TextColor;
  className?: string;
};

/**
 * Typography primitive: system font (SF Pro / Roboto) on the iOS type scale.
 * - Titles are announced as headers unless `accessibilityRole` is given.
 * - Font scaling stays on; only large titles are capped (see typography.ts).
 */
export function Text({
  variant = "body",
  color = "default",
  className,
  accessibilityRole,
  maxFontSizeMultiplier,
  style,
  ...rest
}: TextProps) {
  const isGlass = useOnGlass();
  const glass = useGlassUi();
  const glassKey = isGlass && !HAS_COLOR_CLASS.test(className ?? "") ? GLASS_COLOR[color] : undefined;
  // cx: a caller's colour (e.g. a tone class) overrides the role colour.
  const classes = cx(typeClassName[variant], COLOR_CLASS[color], className);
  return (
    <RNText
      className={classes}
      style={glassKey ? [{ color: glass[glassKey] }, style] : style}
      accessibilityRole={accessibilityRole ?? (headingVariants.has(variant) ? "header" : undefined)}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? maxFontScale[variant]}
      {...rest}
    />
  );
}

/**
 * Eyebrow: the small label above a value or section ("OUTSTANDING", "LIVE").
 * Small caps: uppercase + wide tracking (the app is English only, D-EN).
 */
export function Eyebrow({
  variant = "caption1",
  className,
  ...rest
}: Omit<TextProps, "variant"> & { variant?: Extract<TypeVariant, "caption1" | "footnote"> }) {
  return (
    <Text
      variant={variant}
      color="muted"
      className={cx("font-semibold uppercase tracking-wide", className)}
      {...rest}
    />
  );
}
