/**
 * Liquid Glass building blocks for the redesigned shell (startup, student
 * Home, floating tab bar). Colours come from `glassUi` tokens.
 *
 * Layering (Liquid Glass rules):
 * - `AmbientBackground`: the content ground, a soft blue gradient with glows.
 * - `FrostCard` / `FrostPill`: CONTENT surfaces. A translucent tonal fill
 *   with a top sheen and a light rim, no live blur: glass is reserved for
 *   the navigation layer, and a blur under every card costs GPU time on
 *   Android for no visible gain over a smooth gradient.
 * - `GlassChrome`: NAVIGATION surfaces (tab bar). Real Liquid Glass
 *   (`GlassView`) on iOS 26+, otherwise the same frosted recipe with a
 *   stronger fill so it reads as the layer above the cards. `flat` drops the
 *   glass, sheen and shadow: that is how buttons are drawn.
 */
import { GlassView } from "expo-glass-effect";
import { useId, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { useReduceTransparency } from "@/design/accessibility";
import { hasLiquidGlass } from "@/design/GlassSurface";
import { haptics } from "@/design/haptics";
import { useColorSchemeName, useGlassUi } from "@/theme/use-theme-colors";

/** SVG-safe unique id (React ids contain colons). */
export function useSvgId(prefix: string): string {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

// ─── Ground ─────────────────────────────────────────────────────────────────

/** Full-bleed ambient gradient behind a glass screen. Render first, absolute. */
export function AmbientBackground() {
  const c = useGlassUi();
  const scheme = useColorSchemeName();
  const id = useSvgId("amb");
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.groundTop} />
            <Stop offset="0.5" stopColor={c.groundMid} />
            <Stop offset="1" stopColor={c.groundBottom} />
          </LinearGradient>
          <RadialGradient id={`${id}a`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={c.glowA} stopOpacity={scheme === "dark" ? 0.55 : 0.9} />
            <Stop offset="1" stopColor={c.glowA} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}b`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={c.glowB} stopOpacity={scheme === "dark" ? 0.5 : 0.8} />
            <Stop offset="1" stopColor={c.glowB} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`${id}s`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.glowA} stopOpacity={0} />
            <Stop offset="0.6" stopColor={c.glowA} stopOpacity={scheme === "dark" ? 0.7 : 0.6} />
            <Stop offset="1" stopColor={c.glowA} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="860" fill={`url(#${id}g)`} />
        <Ellipse cx="360" cy="40" rx="220" ry="150" fill={`url(#${id}a)`} />
        <Ellipse cx="20" cy="520" rx="200" ry="220" fill={`url(#${id}b)`} />
        <Ellipse cx="380" cy="760" rx="240" ry="190" fill={`url(#${id}a)`} />
        {/* The light streak across the top-right corner of the mockups. */}
        <Path d="M250 70 C 300 40, 340 18, 400 0 L 400 14 C 350 30, 310 52, 262 84 Z" fill={`url(#${id}s)`} />
      </Svg>
    </View>
  );
}

// ─── Frosted content surfaces ───────────────────────────────────────────────

/** Sheen + rim drawn inside a frosted surface. */
function Sheen({ radius, strong = false }: { radius: number; strong?: boolean }) {
  const c = useGlassUi();
  const id = useSvgId("sh");
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.35" y2="1">
            <Stop offset="0" stopColor={c.cardSheen} stopOpacity={strong ? 1 : 0.9} />
            <Stop offset="0.55" stopColor={c.cardSheen} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export type FrostCardProps = Omit<PressableProps, "style" | "children"> & {
  radius?: number;
  style?: StyleProp<ViewStyle>;
  /** Extra fill on top of the card fill (e.g. a nav-layer surface). */
  fill?: string;
  children?: ReactNode;
};

/**
 * Frosted content card: translucent fill, sheen, light rim, soft shadow.
 * Pressable when `onPress` is set (scales down slightly while pressed).
 */
export function FrostCard({ radius = 20, style, fill, onPress, children, ...rest }: FrostCardProps) {
  const c = useGlassUi();
  const reduceTransparency = useReduceTransparency();
  const surface: ViewStyle = {
    borderRadius: radius,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: c.cardRim,
    backgroundColor: reduceTransparency ? c.groundMid : (fill ?? c.cardFill),
    boxShadow: `0px 6px 18px ${c.cardShadow}`,
  };
  if (!onPress) {
    return (
      <View style={[surface, style]} {...(rest as object)}>
        <Sheen radius={radius} />
        {children}
      </View>
    );
  }
  return (
    <Pressable
      onPress={(e) => {
        haptics.selection();
        onPress(e);
      }}
      accessibilityRole="button"
      style={({ pressed }) => [surface, style, pressed && styles.pressed]}
      {...rest}
    >
      <Sheen radius={radius} />
      {children}
    </Pressable>
  );
}

/** Small secondary capsule button ("View menu ›", "Request"). Flat: fill + rim, no sheen or shadow. */
export function FrostPill({
  onPress,
  accessibilityLabel,
  accessibilityHint,
  children,
  style,
}: {
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useGlassUi();
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      hitSlop={8}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: c.pillFill, borderColor: c.pillRim },
        style,
        pressed && styles.pressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

// ─── Navigation-layer glass ─────────────────────────────────────────────────

/**
 * Navigation-layer surface (tab bar, header bell). iOS 26+: real Liquid
 * Glass. Elsewhere: a stronger frosted fill + sheen + rim.
 */
export function GlassChrome({
  radius,
  style,
  children,
  isInteractive = false,
  flat = false,
  shadow = true,
}: {
  radius: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  isInteractive?: boolean;
  /** Plain fill + rim: no Liquid Glass, sheen or shadow (buttons). */
  flat?: boolean;
  /** Drop shadow under the chrome (default on). The floating tab bar turns it off: no halo at the screen bottom. */
  shadow?: boolean;
}) {
  const c = useGlassUi();
  const scheme = useColorSchemeName();
  const reduceTransparency = useReduceTransparency();
  const shape: ViewStyle = { borderRadius: radius, borderCurve: "continuous" };
  if (hasLiquidGlass && !reduceTransparency && !flat) {
    return (
      <View style={[shape, shadow ? { boxShadow: `0px 10px 28px ${c.cardShadow}` } : null, style]}>
        <GlassView
          glassEffectStyle="regular"
          colorScheme={scheme}
          isInteractive={isInteractive}
          style={[StyleSheet.absoluteFill, shape]}
        />
        {children}
      </View>
    );
  }
  return (
    <View
      style={[
        shape,
        {
          borderWidth: 1,
          borderColor: c.cardRim,
          // No live blur here, so the nav layer gets a near-opaque frosted fill:
          // content scrolling underneath must never compete with its labels.
          backgroundColor: reduceTransparency ? c.groundMid : c.navFill,
          ...(flat || !shadow ? null : { boxShadow: `0px 10px 28px ${c.cardShadow}` }),
        },
        style,
      ]}
    >
      {flat ? null : <Sheen radius={radius} strong />}
      {children}
    </View>
  );
}

// ─── Icons ──────────────────────────────────────────────────────────────────

/** Gate glyph (arched gate with bars), drawn to match lucide's 24-grid stroke style. */
export function GateIcon({
  size = 24,
  color,
  strokeWidth = 2,
}: {
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 20h18" />
      <Path d="M4 20V7.5" />
      <Path d="M20 20V7.5" />
      <Path d="M4 8.5C7 6 9.5 5 12 5s5 1 8 3.5" />
      <Path d="M8 20V6.3" />
      <Path d="M12 20V5" />
      <Path d="M16 20V6.3" />
    </Svg>
  );
}

/**
 * QR glyph (assets/illustrations/qr-code-svgrepo-com.svg, 24-grid, filled):
 * the Gate Pass tab button. A solid glyph, so `strokeWidth` is accepted for
 * lucide compatibility and ignored.
 */
const QR_PATH =
  "M5.214,4 C4.543,4 4,4.543 4,5.214 L4,6.785 C4,7.456 4.543,8 5.214,8 L6.785,8 C7.456,8 8,7.456 8,6.785 L8,5.214 C8,4.543 7.456,4 6.785,4 L5.214,4 Z M5.214,3 L6.785,3 C8.008,3 9,3.991 9,5.214 L9,6.785 C9,8.008 8.008,9 6.785,9 L5.214,9 C3.991,9 3,8.008 3,6.785 L3,5.214 C3,3.991 3.991,3 5.214,3 Z M5.214,15 L6.785,15 C8.008,15 9,15.991 9,17.214 L9,18.785 C9,20.008 8.008,21 6.785,21 L5.214,21 C3.991,21 3,20.008 3,18.785 L3,17.214 C3,15.991 3.991,15 5.214,15 Z M5.214,16 C4.543,16 4,16.543 4,17.214 L4,18.785 C4,19.456 4.543,20 5.214,20 L6.785,20 C7.456,20 8,19.456 8,18.785 L8,17.214 C8,16.543 7.456,16 6.785,16 L5.214,16 Z M17.214,3 L18.785,3 C20.008,3 21,3.991 21,5.214 L21,6.785 C21,8.008 20.008,9 18.785,9 L17.214,9 C15.991,9 15,8.008 15,6.785 L15,5.214 C15,3.991 15.991,3 17.214,3 Z M17.214,4 C16.543,4 16,4.543 16,5.214 L16,6.785 C16,7.456 16.543,8 17.214,8 L18.785,8 C19.456,8 20,7.456 20,6.785 L20,5.214 C20,4.543 19.456,4 18.785,4 L17.214,4 Z M13,20 L13,19.5 C13,19.223 13.223,19 13.5,19 C13.776,19 14,19.223 14,19.5 L14,20 L14.5,20 C14.776,20 15,20.223 15,20.5 C15,20.776 14.776,21 14.5,21 L12.5,21 C12.223,21 12,20.776 12,20.5 C12,20.223 12.223,20 12.5,20 L13,20 Z M13,11 L14,11 L14,10.5 C14,10.223 14.223,10 14.5,10 C14.776,10 15,10.223 15,10.5 L15,11.5 C15,11.776 14.776,12 14.5,12 L11.5,12 C11.223,12 11,11.776 11,11.5 C11,11.223 11.223,11 11.5,11 L12,11 L12,10 L11.5,10 C11.223,10 11,9.776 11,9.5 C11,9.223 11.223,9 11.5,9 L12.5,9 C12.776,9 13,9.223 13,9.5 L13,11 L13,11 Z M19,12 L19,12.5 C19,12.776 18.776,13 18.5,13 C18.223,13 18,12.776 18,12.5 L18,10.5 C18,10.223 18.223,10 18.5,10 C18.776,10 19,10.223 19,10.5 L19,11 L20,11 L20,10.5 C20,10.223 20.223,10 20.5,10 C20.776,10 21,10.223 21,10.5 L21,11.5 C21,11.776 20.776,12 20.5,12 L19,12 Z M13,14 L11.5,14 C11.223,14 11,13.776 11,13.5 C11,13.223 11.223,13 11.5,13 L13.5,13 C13.776,13 14,13.223 14,13.5 L14,15.5 C14,15.776 13.776,16 13.5,16 L10.5,16 C10.223,16 10,15.776 10,15.5 C10,15.223 10.223,15 10.5,15 L13,15 L13,14 L13,14 Z M5.5,5 L6.5,5 C6.776,5 7,5.223 7,5.5 L7,6.5 C7,6.776 6.776,7 6.5,7 L5.5,7 C5.223,7 5,6.776 5,6.5 L5,5.5 C5,5.223 5.223,5 5.5,5 Z M5.5,17 L6.5,17 C6.776,17 7,17.223 7,17.5 L7,18.5 C7,18.776 6.776,19 6.5,19 L5.5,19 C5.223,19 5,18.776 5,18.5 L5,17.5 C5,17.223 5.223,17 5.5,17 Z M17.5,5 L18.5,5 C18.776,5 19,5.223 19,5.5 L19,6.5 C19,6.776 18.776,7 18.5,7 L17.5,7 C17.223,7 17,6.776 17,6.5 L17,5.5 C17,5.223 17.223,5 17.5,5 Z M13,5 L13,4 L11,4 L11,5.5 C11,5.776 10.776,6 10.5,6 C10.223,6 10,5.776 10,5.5 L10,3.5 C10,3.223 10.223,3 10.5,3 L13.5,3 C13.776,3 14,3.223 14,3.5 L14,5.5 C14,5.776 13.776,6 13.5,6 L12.5,6 C12.223,6 12,5.776 12,5.5 C12,5.223 12.223,5 12.5,5 L13,5 Z M10.5,8 C10.223,8 10,7.776 10,7.5 C10,7.223 10.223,7 10.5,7 L13.5,7 C13.776,7 14,7.223 14,7.5 C14,7.776 13.776,8 13.5,8 L10.5,8 Z M11,18 L11,20.5 C11,20.776 10.776,21 10.5,21 C10.223,21 10,20.776 10,20.5 L10,17.5 C10,17.223 10.223,17 10.5,17 L13.5,17 C13.776,17 14,17.223 14,17.5 C14,17.776 13.776,18 13.5,18 L11,18 Z M9,12 L9.5,12 C9.776,12 10,12.223 10,12.5 L10,13.5 C10,13.776 9.776,14 9.5,14 C9.223,14 9,13.776 9,13.5 L9,13 L8.5,13 C8.223,13 8,12.776 8,12.5 L8,10.5 C8,10.223 8.223,10 8.5,10 L9.5,10 C9.776,10 10,10.223 10,10.5 C10,10.776 9.776,11 9.5,11 L9,11 L9,12 Z M6,11 L5.5,11 C5.223,11 5,10.776 5,10.5 C5,10.223 5.223,10 5.5,10 L6.5,10 C6.776,10 7,10.223 7,10.5 L7,13.5 C7,13.776 6.776,14 6.5,14 C6.223,14 6,13.776 6,13.5 L6,11 Z M16,10.5 C16,10.223 16.223,10 16.5,10 C16.776,10 17,10.223 17,10.5 L17,12.5 C17,12.776 16.776,13 16.5,13 C16.223,13 16,12.776 16,12.5 L16,10.5 Z M20,14 L20,13.5 C20,13.223 20.223,13 20.5,13 C20.776,13 21,13.223 21,13.5 L21,14.5 C21,14.776 20.776,15 20.5,15 L17.5,15 C17.223,15 17,14.776 17,14.5 C17,14.223 17.223,14 17.5,14 L20,14 Z M16,16 L18.5,16 C18.776,16 19,16.223 19,16.5 C19,16.776 18.776,17 18.5,17 L15.5,17 C15.223,17 15,16.776 15,16.5 L15,14.5 C15,14.223 15.223,14 15.5,14 C15.776,14 16,14.223 16,14.5 L16,16 Z M20,20 L20,16.5 C20,16.223 20.223,16 20.5,16 C20.776,16 21,16.223 21,16.5 L21,20.5 C21,20.776 20.776,21 20.5,21 L16.5,21 C16.223,21 16,20.776 16,20.5 C16,20.223 16.223,20 16.5,20 L20,20 Z M15.5,19 C15.223,19 15,18.776 15,18.5 C15,18.223 15.223,18 15.5,18 L18.5,18 C18.776,18 19,18.223 19,18.5 C19,18.776 18.776,19 18.5,19 L15.5,19 Z M4,13 L4.5,13 C4.776,13 5,13.223 5,13.5 C5,13.776 4.776,14 4.5,14 L3.5,14 C3.223,14 3,13.776 3,13.5 L3,10.5 C3,10.223 3.223,10 3.5,10 C3.776,10 4,10.223 4,10.5 L4,13 Z";

export function QrGlyph({ size = 24, color }: { size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d={QR_PATH} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.92, transform: [{ scale: 0.98 }] },
  pill: {
    minHeight: 34,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    alignSelf: "flex-start",
  },
});
