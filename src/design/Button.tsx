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
 * On the ambient glass ground it is a flat glass capsule in the same colours
 * as `GlowButton` (primary, danger) and `FrostPill` (secondary).
 *
 * Icon-only buttons: use `IconButton`, which requires an accessibilityLabel.
 */
import { Button as HeroButton, Spinner, type ButtonSize, type ButtonVariant } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, type GestureResponderEvent, type ViewStyle } from "react-native";

import { cx } from "@/design/cx";
import { useAquaFill } from "@/design/glass/GlowButton";
import { haptics, type HapticKind } from "@/design/haptics";
import { useOnGlass } from "@/theme/glass-ground";
import type { PaletteKey } from "@/theme/tokens";
import { useCSSColor, useGlassUi } from "@/theme/use-theme-colors";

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

export function Button(props: ButtonProps) {
  return useOnGlass() ? <GlassButton {...props} /> : <SolidButton {...props} />;
}

/** Fill, rim and label colour per variant on glass. */
function useGlassButtonLook(variant: ButtonVariant): { surface: ViewStyle; ink: string } {
  const c = useGlassUi();
  const aqua = useAquaFill();
  switch (variant) {
    case "primary":
      return { surface: { backgroundColor: aqua, borderColor: aqua }, ink: c.buttonInk };
    case "danger":
    case "danger-soft":
      return { surface: { backgroundColor: c.dangerFill, borderColor: c.dangerRim }, ink: c.dangerInk };
    case "outline":
      return { surface: { backgroundColor: c.fieldFill, borderColor: c.fieldRim }, ink: c.ink };
    case "ghost":
      return { surface: { borderColor: "transparent" }, ink: c.linkInk };
    default:
      return { surface: { backgroundColor: c.pillFill, borderColor: c.pillRim }, ink: c.pillInk };
  }
}

function GlassButton({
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
  const { surface, ink } = useGlassButtonLook(variant);
  const disabled = isDisabled || isLoading;
  return (
    <Pressable
      onPress={(event) => {
        if (haptic) haptics[haptic]();
        onPress?.(event);
      }}
      disabled={disabled}
      className={cx("active:opacity-80", isFullWidth && "w-full", className)}
      style={[
        glassStyles.button,
        glassStyles[size],
        { minHeight: MIN_HEIGHT[size] },
        surface,
        isDisabled && !isLoading && glassStyles.disabled,
      ]}
      hitSlop={size === "sm" ? 4 : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy: isLoading }}
      testID={testID}
    >
      {isLoading ? (
        <ActivityIndicator size="small" color={ink} />
      ) : Icon ? (
        <Icon size={ICON_SIZE[size]} color={ink} strokeWidth={2.2} />
      ) : null}
      <RNText style={[glassStyles.label, size === "sm" && glassStyles.labelSm, { color: ink }]} maxFontSizeMultiplier={1.8}>
        {label}
      </RNText>
    </Pressable>
  );
}

const glassStyles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderCurve: "continuous",
    paddingVertical: 8,
    gap: 8,
  },
  sm: { paddingHorizontal: 14, gap: 6 },
  md: { paddingHorizontal: 20 },
  lg: { paddingHorizontal: 24 },
  disabled: { opacity: 0.5 },
  label: { fontSize: 13.6, lineHeight: 17.6, fontWeight: "700", textAlign: "center", flexShrink: 1 },
  labelSm: { fontSize: 12.4, lineHeight: 16 },
});

function SolidButton({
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
      animation={false}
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
      animation={false}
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
