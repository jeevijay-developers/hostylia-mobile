/**
 * Card: a SOLID tonal content surface (never glass). Matches the web
 * `rounded-2xl border bg-card` card, with the iOS continuous corner.
 *
 * - `<Card>` is static.
 * - `<Card onPress>` becomes a button with platform press feedback: a
 *   subtle scale plus an iOS highlight or an Android ripple, and an
 *   optional haptic. Give it an `accessibilityLabel` when its text alone
 *   does not describe the action.
 */
import { PressableFeedback } from "heroui-native";
import type { ReactNode } from "react";
import { Platform, View, type GestureResponderEvent, type ViewProps } from "react-native";

import { cx } from "@/design/cx";
import { haptics, type HapticKind } from "@/design/haptics";

export type CardSurface = "card" | "secondary";

const SURFACE_CLASS: Record<CardSurface, string> = {
  card: "border border-border bg-card",
  secondary: "border border-border bg-surface-secondary",
};

const CONTINUOUS = { borderCurve: "continuous" as const };

type CardBaseProps = {
  children?: ReactNode;
  /** `card` (default) or the quieter `secondary` ground for nested groups. */
  surface?: CardSurface;
  /** Default `p-4`; pass `false` for edge-to-edge content (lists, media). */
  padded?: boolean;
  className?: string;
};

export type CardProps = CardBaseProps &
  Omit<ViewProps, "children"> & {
    onPress?: (event: GestureResponderEvent) => void;
    onLongPress?: (event: GestureResponderEvent) => void;
    /** Haptic on press. Default none (navigation taps stay quiet). */
    haptic?: HapticKind;
    isDisabled?: boolean;
  };

export function Card({
  children,
  surface = "card",
  padded = true,
  className,
  style,
  onPress,
  onLongPress,
  haptic,
  isDisabled = false,
  accessibilityRole,
  ...rest
}: CardProps) {
  // Edge-to-edge cards clip their rows/media to the rounded corners.
  const classes = cx("rounded-card", SURFACE_CLASS[surface], padded ? "p-4" : "overflow-hidden", className);

  if (!onPress && !onLongPress) {
    return (
      <View className={classes} style={[CONTINUOUS, style]} accessibilityRole={accessibilityRole} {...rest}>
        {children}
      </View>
    );
  }

  return (
    <PressableFeedback
      className={cx("overflow-hidden", classes)}
      style={[CONTINUOUS, style]}
      accessibilityRole={accessibilityRole ?? "button"}
      accessibilityState={{ disabled: isDisabled }}
      isDisabled={isDisabled}
      animation={{ scale: { value: 0.985 } }}
      onPress={(event) => {
        if (haptic) haptics[haptic]();
        onPress?.(event);
      }}
      onLongPress={onLongPress}
      {...rest}
    >
      {Platform.OS === "android" ? <PressableFeedback.Ripple /> : <PressableFeedback.Highlight />}
      {children}
    </PressableFeedback>
  );
}
