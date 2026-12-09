/**
 * Button: the app's one button, over HeroUI `Button` (which already maps
 * `primary` to the brand teal, `danger` to destructive, etc.).
 *
 * What this wrapper adds:
 * - 44pt+ touch targets: HeroUI's sizes are fixed heights on the 14px rem
 *   (sm 35, md 42), so heights become minimums (sm 36 + hit slop, md 48,
 *   lg 54) and the label can grow with the user's font size.
 * - `isLoading` (spinner, button disabled, `accessibilityState.busy`).
 * - An optional leading Lucide icon, tinted to the label.
 * - `haptic`: fire a haptic on press (e.g. `success` is NOT right here: use
 *   `haptics.success()` when the server confirms; on press use `impact`).
 *
 * Icon-only buttons: use `IconButton`, which requires an accessibilityLabel.
 */
import { Button as HeroButton, Spinner, type ButtonSize, type ButtonVariant } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import type { GestureResponderEvent } from "react-native";

import { cx } from "@/design/cx";
import { haptics, type HapticKind } from "@/design/haptics";
import type { PaletteKey } from "@/theme/tokens";
import { useCSSColor } from "@/theme/use-theme-colors";

export type AppButtonVariant = ButtonVariant;
export type AppButtonSize = ButtonSize;

const MIN_HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 48, lg: 54 };
const ICON_SIZE: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

/**
 * Label colour per variant (mirrors heroui-native button.css), for the icon
 * and spinner. HeroUI owns the label class itself.
 */
const CONTENT_COLOR: Record<ButtonVariant, PaletteKey> = {
  primary: "primaryForeground",
  secondary: "primary",
  tertiary: "foreground",
  outline: "foreground",
  ghost: "foreground",
  danger: "destructiveForeground",
  "danger-soft": "destructive",
};

export type ButtonProps = {
  label: string;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  isLoading?: boolean;
  isDisabled?: boolean;
  /** Stretch to the container width. */
  isFullWidth?: boolean;
  haptic?: HapticKind;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  className?: string;
  testID?: string;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  icon: Icon,
  isLoading = false,
  isDisabled = false,
  isFullWidth = false,
  haptic,
  accessibilityLabel,
  accessibilityHint,
  className,
  testID,
}: ButtonProps) {
  const contentColor = useCSSColor(CONTENT_COLOR[variant]);
  const disabled = isDisabled || isLoading;
  return (
    <HeroButton
      variant={variant}
      size={size}
      isDisabled={disabled}
      onPress={(event) => {
        if (haptic) haptics[haptic]();
        onPress?.(event);
      }}
      className={cx("h-auto py-2", isFullWidth && "w-full", className)}
      style={{ minHeight: MIN_HEIGHT[size] }}
      hitSlop={size === "sm" ? 4 : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy: isLoading }}
      testID={testID}
    >
      {isLoading ? (
        <Spinner size="sm" color={contentColor} />
      ) : Icon ? (
        <Icon size={ICON_SIZE[size]} color={contentColor} strokeWidth={2.2} />
      ) : null}
      <HeroButton.Label maxFontSizeMultiplier={1.8}>{label}</HeroButton.Label>
    </HeroButton>
  );
}

export type IconButtonProps = {
  icon: LucideIcon;
  /** Required: icon-only buttons are invisible to screen readers without it. */
  accessibilityLabel: string;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  isDisabled?: boolean;
  haptic?: HapticKind;
  className?: string;
};

/** Circular icon-only button, 44pt. */
export function IconButton({
  icon: Icon,
  accessibilityLabel,
  onPress,
  variant = "ghost",
  isDisabled = false,
  haptic,
  className,
}: IconButtonProps) {
  const color = useCSSColor(CONTENT_COLOR[variant]);
  return (
    <HeroButton
      variant={variant}
      isIconOnly
      isDisabled={isDisabled}
      onPress={(event) => {
        if (haptic) haptics[haptic]();
        onPress?.(event);
      }}
      className={cx("rounded-full", className)}
      style={{ width: 44, height: 44 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
    >
      <Icon size={20} color={color} strokeWidth={2.2} />
    </HeroButton>
  );
}
