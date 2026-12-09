import { Text as RNText, type TextProps as RNTextProps } from "react-native";

import { cx } from "@/design/cx";
import {
  headingVariants,
  maxFontScale,
  typeClassName,
  type TypeVariant,
} from "@/theme/typography";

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
  ...rest
}: TextProps) {
  // cx: a caller's colour (e.g. a tone class) overrides the role colour.
  const classes = cx(typeClassName[variant], COLOR_CLASS[color], className);
  return (
    <RNText
      className={classes}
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
