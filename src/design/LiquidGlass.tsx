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
 * - `GlassChrome`: NAVIGATION surfaces (tab bar, header bell). Real Liquid
 *   Glass (`GlassView`) on iOS 26+, otherwise the same frosted recipe with a
 *   stronger fill so it reads as the layer above the cards.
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

/** Small secondary capsule button ("View menu ›", "Request"). */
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
        { backgroundColor: c.pillFill, borderColor: c.pillRim, boxShadow: `0px 3px 10px ${c.cardShadow}` },
        style,
        pressed && styles.pressed,
      ]}
    >
      <Sheen radius={999} strong />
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
}: {
  radius: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  isInteractive?: boolean;
}) {
  const c = useGlassUi();
  const scheme = useColorSchemeName();
  const reduceTransparency = useReduceTransparency();
  const shape: ViewStyle = { borderRadius: radius, borderCurve: "continuous" };
  if (hasLiquidGlass && !reduceTransparency) {
    return (
      <View style={[shape, { boxShadow: `0px 10px 28px ${c.cardShadow}` }, style]}>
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
          boxShadow: `0px 10px 28px ${c.cardShadow}`,
        },
        style,
      ]}
    >
      <Sheen radius={radius} strong />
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
