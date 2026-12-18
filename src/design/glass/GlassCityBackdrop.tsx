/**
 * GlassCityBackdrop: the bottom glow and the translucent glass "buildings"
 * rising from both bottom edges (startup screen, login). Decorative,
 * absolute at the bottom of its parent, never intercepts touches.
 */
import { StyleSheet, View, type DimensionValue } from "react-native";
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

import { useSvgId } from "@/design/LiquidGlass";
import { useColorSchemeName, useGlassUi } from "@/theme/use-theme-colors";

export type GlassCityBackdropProps = {
  /** Height of the band (dp or %). Default "34%". */
  height?: DimensionValue;
  /** Overall opacity (e.g. lower behind a form). Default 1. */
  opacity?: number;
};

export function GlassCityBackdrop({ height = "34%", opacity = 1 }: GlassCityBackdropProps) {
  const c = useGlassUi();
  const isDark = useColorSchemeName() === "dark";
  const id = useSvgId("city");
  const rimOpacity = isDark ? 0.75 : 0.9;
  const shape = { fill: `url(#${id}shape)`, stroke: `url(#${id}rim)`, strokeWidth: 2 };
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.band, { height, opacity }]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 841 620" preserveAspectRatio="xMidYMax slice">
        <Defs>
          <RadialGradient id={`${id}glow`} cx="0.5" cy="1" r="0.6">
            <Stop offset="0" stopColor={c.startupGlow} stopOpacity={isDark ? 0.9 : 1} />
            <Stop offset="1" stopColor={c.startupGlow} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`${id}shape`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.startupShapeFill} stopOpacity={isDark ? 0.55 : 0.5} />
            <Stop offset="1" stopColor={c.startupShapeFill} stopOpacity={0.95} />
          </LinearGradient>
          <LinearGradient id={`${id}rim`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.startupShapeRim} stopOpacity={rimOpacity} />
            <Stop offset="0.7" stopColor={c.startupShapeRim} stopOpacity={0.15} />
          </LinearGradient>
        </Defs>
        <Ellipse cx="420" cy="640" rx="520" ry="300" fill={`url(#${id}glow)`} />
        {/* Left: back, front, low slab. Right: back, front. (mockup geometry, 841 × 620 bottom band) */}
        <Path d="M0 30 L95 95 Q128 118 128 160 L128 620 L0 620 Z" {...shape} />
        <Path d="M138 250 Q138 227 158 238 L240 295 Q272 318 272 355 L272 620 L138 620 Z" {...shape} />
        <Path d="M0 275 L170 385 Q195 405 195 440 L195 620 L0 620 Z" {...shape} />
        <Path d="M841 55 L660 170 Q628 192 628 230 L628 620 L841 620 Z" {...shape} />
        <Path d="M841 225 L540 420 Q502 445 502 490 L502 620 L841 620 Z" {...shape} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
