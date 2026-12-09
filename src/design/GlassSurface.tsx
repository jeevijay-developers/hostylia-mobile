/**
 * GlassSurface: the app's ONE translucent material.
 *
 * Where it goes: the navigation layer that floats ABOVE content: headers,
 * toolbars, floating action buttons, bottom sheets, toasts, the property
 * switcher pill. NEVER on content cards, list rows or stat tiles: those are
 * solid tonal surfaces (`Card`). Glass on content hurts legibility and
 * breaks the Liquid Glass hierarchy (content below, controls on glass).
 *
 * Rendering by platform:
 * - iOS 26+ (Liquid Glass available, Reduce Transparency off): `GlassView`
 *   from expo-glass-effect, colour scheme pinned to the in-app theme.
 * - Older iOS: `BlurView` with the system material for the theme.
 * - Android / web: `BlurView` (semi-transparent on Android without a blur
 *   target) + a tonal wash + a hairline border: the Material 3 take on a
 *   floating surface.
 * - Reduce Transparency (iOS setting): an opaque tonal surface.
 *
 * The glass layer sits behind `children` (absolute fill, same radius), so
 * `className` / `style` padding and layout apply as on a plain View.
 */
import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type ColorValue, type ViewProps } from "react-native";

import { useReduceTransparency } from "@/design/accessibility";
import { cx } from "@/design/cx";
import { radius as radiusTokens } from "@/theme/tokens";
import { useColorSchemeName } from "@/theme/use-theme-colors";

/**
 * True on iOS 26+ builds where `GlassView` renders real Liquid Glass.
 * Computed once: availability cannot change while the app runs.
 */
export const hasLiquidGlass: boolean =
  Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

export type GlassVariant = "regular" | "clear";

export type GlassSurfaceProps = ViewProps & {
  /** `regular` (default) for bars, sheets and toasts; `clear` over rich media only. */
  variant?: GlassVariant;
  /** Corner radius in dp. Default 16; use `radius.pill` for capsules. */
  radius?: number;
  /** Optional tint (a token colour from `useCSSColor`), e.g. a primary FAB. */
  tintColor?: ColorValue;
  /** Liquid Glass touch response (iOS 26). For floating controls only. */
  isInteractive?: boolean;
  className?: string;
  children?: ReactNode;
};

export function GlassSurface({
  variant = "regular",
  radius = radiusTokens.xl,
  tintColor,
  isInteractive = false,
  className,
  style,
  children,
  ...rest
}: GlassSurfaceProps) {
  const scheme = useColorSchemeName();
  const reduceTransparency = useReduceTransparency();
  const shape = { borderRadius: radius, borderCurve: "continuous" as const };

  if (hasLiquidGlass && !reduceTransparency) {
    return (
      <View className={className} style={[shape, style]} {...rest}>
        <GlassView
          pointerEvents={isInteractive ? "auto" : "none"}
          glassEffectStyle={variant}
          colorScheme={scheme}
          tintColor={tintColor}
          isInteractive={isInteractive}
          style={[StyleSheet.absoluteFill, shape]}
        />
        {children}
      </View>
    );
  }

  const isDark = scheme === "dark";
  const blurTint =
    Platform.OS === "ios"
      ? variant === "clear"
        ? isDark
          ? "systemUltraThinMaterialDark"
          : "systemUltraThinMaterialLight"
        : isDark
          ? "systemChromeMaterialDark"
          : "systemChromeMaterialLight"
      : isDark
        ? "dark"
        : "light";

  return (
    <View
      className={cx("overflow-hidden border-glass-border", className)}
      style={[shape, styles.hairline, style]}
      {...rest}
    >
      {reduceTransparency ? (
        <View pointerEvents="none" className="bg-surface-secondary" style={StyleSheet.absoluteFill} />
      ) : (
        <>
          <BlurView
            pointerEvents="none"
            tint={blurTint}
            intensity={Platform.OS === "ios" ? 100 : 40}
            style={StyleSheet.absoluteFill}
          />
          {Platform.OS === "ios" ? null : (
            <View pointerEvents="none" className="bg-glass-wash" style={StyleSheet.absoluteFill} />
          )}
        </>
      )}
      {tintColor ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: tintColor, opacity: 0.18 }]}
        />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hairline: { borderWidth: StyleSheet.hairlineWidth },
});
