/**
 * Card: a SOLID tonal content surface. Matches the web
 * `rounded-2xl border bg-card` card, with the iOS continuous corner. On the
 * ambient glass ground it is the same translucent surface as `FrostCard`.
 *
 * - `<Card>` is static.
 * - `<Card onPress>` becomes a button with platform press feedback: a
 *   highlight, and an
 *   optional haptic. Give it an `accessibilityLabel` when its text alone
 *   does not describe the action.
 */
import { PressableFeedback } from "heroui-native";
import type { ReactNode } from "react";
import { View, type GestureResponderEvent, type ViewProps, type ViewStyle } from "react-native";

import { cx } from "@/design/cx";
import { haptics, type HapticKind } from "@/design/haptics";
import { useFrostSurface } from "@/design/LiquidGlass";
import { useOnGlass } from "@/theme/glass-ground";
import { useGlassUi } from "@/theme/use-theme-colors";

export type CardSurface = "card" | "secondary";

const SURFACE_CLASS: Record<CardSurface, string> = {
  card: "border border-border bg-card",
  secondary: "border border-border bg-surface-secondary",
};

const CONTINUOUS = { borderCurve: "continuous" as const };

const GLASS_RADIUS: Record<CardSurface, number> = { card: 22, secondary: 16 };

/** The surface of a card: classes off glass, the frosted style on it (a caller's own `bg-*` / `border-*` colour wins). */
function useCardSurface(surface: CardSurface, className: string | undefined): { classes: string; style: ViewStyle } {
  const isGlass = useOnGlass();
  const c = useGlassUi();
  const frost = useFrostSurface(GLASS_RADIUS[surface], surface === "secondary" ? c.fieldFill : undefined);
  if (!isGlass) return { classes: cx("rounded-card", SURFACE_CLASS[surface]), style: CONTINUOUS };
  const { backgroundColor, borderColor, ...shape } = frost;
  return {
    classes: "",
    style: {
      ...shape,
      ...(/(^|\s)bg-/.test(className ?? "") ? null : { backgroundColor }),
      ...(/(^|\s)border-/.test(className ?? "") ? null : { borderColor }),
    },
  };
}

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
  const look = useCardSurface(surface, className);
  const classes = cx(look.classes, padded ? "p-4" : "overflow-hidden", className);

  if (!onPress && !onLongPress) {
    return (
      <View className={classes} style={[look.style, style]} accessibilityRole={accessibilityRole} {...rest}>
        {children}
      </View>
    );
  }

  return (
    <PressableFeedback
      className={cx("overflow-hidden", classes)}
      style={[look.style, style]}
      accessibilityRole={accessibilityRole ?? "button"}
      accessibilityState={{ disabled: isDisabled }}
      isDisabled={isDisabled}
      animation={false}
      onPress={(event) => {
        if (haptic) haptics[haptic]();
        onPress?.(event);
      }}
      onLongPress={onLongPress}
      {...rest}
    >
      <PressableFeedback.Highlight />
      {children}
    </PressableFeedback>
  );
}
