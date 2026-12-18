/**
 * The tinted hero surface (Home "Fees due", Fees "Total outstanding"):
 * - `GlassHeroSurface`: the one solid brand surface on a glass screen. A
 *   blue gradient with the cyan light wave (SVG), a glowing rim and a soft
 *   shadow; children sit on top in `heroInk`.
 * - `GlassHeroButton`: the light "Pay now" capsule used on that surface.
 * Same look in light and dark (the hero tokens differ slightly per theme).
 */
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { haptics } from "@/design/haptics";
import { useSvgId } from "@/design/LiquidGlass";
import { useGlassUi } from "@/theme/use-theme-colors";

/** The gradient + light wave painted behind the hero content. */
function HeroBackdrop() {
  const c = useGlassUi();
  const id = useSvgId("hero");
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 400 130" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`${id}bg`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.heroFrom} />
            <Stop offset="0.55" stopColor={c.heroVia} />
            <Stop offset="1" stopColor={c.heroTo} />
          </LinearGradient>
          <LinearGradient id={`${id}band`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.heroWaveSoft} stopOpacity={0} />
            <Stop offset="0.6" stopColor={c.heroWaveSoft} stopOpacity={0.35} />
            <Stop offset="1" stopColor={c.heroWave} stopOpacity={0.7} />
          </LinearGradient>
          <LinearGradient id={`${id}line`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.heroWave} stopOpacity={0} />
            <Stop offset="0.5" stopColor={c.heroWave} stopOpacity={0.55} />
            <Stop offset="1" stopColor={c.heroWave} stopOpacity={1} />
          </LinearGradient>
          <RadialGradient id={`${id}glow`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={c.heroWave} stopOpacity={0.75} />
            <Stop offset="1" stopColor={c.heroWave} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="130" fill={`url(#${id}bg)`} />
        <Path d="M120 130 C 200 120, 250 60, 320 30 C 350 18, 380 10, 400 6 L 400 60 C 360 62, 330 75, 300 92 C 260 115, 220 128, 190 130 Z" fill={`url(#${id}band)`} />
        <Path d="M150 130 C 220 105, 270 50, 330 24 C 360 12, 385 6, 400 4" stroke={`url(#${id}line)`} strokeWidth={10} strokeOpacity={0.25} fill="none" />
        <Path d="M150 130 C 220 105, 270 50, 330 24 C 360 12, 385 6, 400 4" stroke={`url(#${id}line)`} strokeWidth={1.6} fill="none" />
        <Path d="M90 130 C 180 118, 240 78, 300 50 C 340 32, 375 24, 400 22" stroke={`url(#${id}line)`} strokeWidth={1} strokeOpacity={0.55} fill="none" />
        <Ellipse cx="385" cy="8" rx="70" ry="40" fill={`url(#${id}glow)`} />
      </Svg>
    </View>
  );
}

/** Brand-gradient hero card (rim, glow, light wave). Lay the content out in `contentStyle`. */
export function GlassHeroSurface({
  children,
  contentStyle,
  style,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useGlassUi();
  return (
    <View style={[styles.hero, { borderColor: c.heroRim, boxShadow: `0px 12px 28px ${c.cardShadow}` }, style]}>
      <View style={styles.clip}>
        <HeroBackdrop />
        <View style={contentStyle}>{children}</View>
      </View>
    </View>
  );
}

/** Light capsule on the hero ("Pay now", "View fees", "Retry"). */
export function GlassHeroButton({
  label,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  style,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useGlassUi();
  return (
    <Pressable
      onPress={() => {
        haptics.impact();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.heroButtonFill, boxShadow: `0px 6px 16px ${c.cardShadow}` },
        style,
        pressed && styles.pressed,
      ]}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.buttonSheen, { borderColor: c.cardSheen }]} />
      <Text style={[styles.buttonText, { color: c.heroButtonInk }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 26, borderWidth: 1.5, borderCurve: "continuous" },
  clip: { borderRadius: 25, overflow: "hidden" },
  button: {
    minHeight: 46,
    paddingHorizontal: 24,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  buttonSheen: { borderRadius: 999, borderTopWidth: 1 },
  buttonText: { fontSize: 17, fontWeight: "700" },
  pressed: { opacity: 0.9, transform: [{ scale: 0.97 }] },
});
