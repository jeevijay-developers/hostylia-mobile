/**
 * GlassSheetGround: the painted ground of every sheet where real Liquid
 * Glass is unavailable (Android, iOS < 26): a vertical blue gradient, a
 * light streak across the top-right corner and (with `hasRim`) a glowing
 * top rim. Used by `Sheet` (gorhom background) and `SheetScreen` (native
 * form sheet body). Opaque, so Reduce Transparency needs no fallback.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { useSvgId } from "@/design/LiquidGlass";
import { useColorSchemeName, useGlassUi } from "@/theme/use-theme-colors";

/** Top corner radius of app sheets. */
export const SHEET_RADIUS = 32;

export function GlassSheetGround({
  hasRim = false,
  style,
  pointerEvents,
}: {
  /** Rounded top corners with the glowing rim (in-app `Sheet`). */
  hasRim?: boolean;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: "auto" | "none" | "box-none" | "box-only";
}) {
  const c = useGlassUi();
  const isDark = useColorSchemeName() === "dark";
  const id = useSvgId("sheet");
  return (
    <View
      pointerEvents={pointerEvents}
      style={[
        style,
        { backgroundColor: c.sheetGroundBottom },
        hasRim && [
          styles.rim,
          { borderColor: c.sheetRim, boxShadow: `0px -6px 24px ${c.sheetGlow}` },
        ],
      ]}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, hasRim && styles.clip]}>
        <Svg width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.sheetGroundTop} />
              <Stop offset="1" stopColor={c.sheetGroundBottom} />
            </LinearGradient>
            <LinearGradient id={`${id}s`} x1="0" y1="1" x2="1" y2="0">
              <Stop offset="0" stopColor={c.sheetStreak} stopOpacity={0} />
              <Stop offset="0.65" stopColor={c.sheetStreak} stopOpacity={isDark ? 0.55 : 0.7} />
              <Stop offset="1" stopColor={c.sheetStreak} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="800" fill={`url(#${id}g)`} />
          <Path d="M230 70 C 290 45, 340 22, 400 0 L 400 10 C 345 30, 300 55, 245 82 Z" fill={`url(#${id}s)`} />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rim: {
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    borderCurve: "continuous",
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  clip: {
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: "hidden",
  },
});
