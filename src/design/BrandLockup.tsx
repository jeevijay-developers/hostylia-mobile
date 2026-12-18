/**
 * BrandLockup: the Hostylia lockup (H mark + wordmark + "SMART RESIDENTIAL
 * MANAGEMENT"), theme-aware: navy wordmark on light, white on dark. The one
 * way to show the logo in the app (headers, startup, auth, not-found).
 *
 * Both lockups stay mounted (one hidden) so a theme switch never flashes an
 * undecoded image. Size it by `height` (width follows the aspect ratio), or
 * with `isFill` let it fill a parent that has the size (startup screen).
 */
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { LOCKUP_DARK, LOCKUP_LIGHT, useThemedBrandLogo } from "@/theme/brand-logo";

export type BrandLockupProps = {
  /** Height in dp. Default 32. Ignored with `isFill`. */
  height?: number;
  /** Fill the parent instead (the parent sets width + aspect ratio). */
  isFill?: boolean;
  /** Hide from screen readers (a visible title already names the screen). */
  isDecorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function BrandLockup({ height = 32, isFill = false, isDecorative = false, style }: BrandLockupProps) {
  const { t } = useTranslation();
  const { isDark, aspect } = useThemedBrandLogo();
  const a11y = isDecorative
    ? { accessible: false as const, accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const }
    : { accessible: true as const, accessibilityRole: "image" as const, accessibilityLabel: t("common.appName") };
  return (
    <View {...a11y} style={[isFill ? styles.fill : { height, width: Math.round(height * aspect) }, style]}>
      <Image source={LOCKUP_LIGHT} style={[styles.image, isDark && styles.hidden]} resizeMode="contain" accessibilityIgnoresInvertColors />
      <Image source={LOCKUP_DARK} style={[styles.image, styles.stacked, !isDark && styles.hidden]} resizeMode="contain" accessibilityIgnoresInvertColors />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: "100%", height: "100%" },
  image: { width: "100%", height: "100%" },
  stacked: { ...StyleSheet.absoluteFill },
  hidden: { opacity: 0 },
});
