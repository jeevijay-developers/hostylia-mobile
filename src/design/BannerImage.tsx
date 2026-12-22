import { Image } from "expo-image";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { useGlassUi } from "@/theme/use-theme-colors";

/** Web-shared banner art (`@/theme/banners`) in a rounded, rimmed frame. Decorative: hidden from screen readers. */
export function BannerImage({
  source,
  aspectRatio = 960 / 404,
  style,
}: {
  source: number;
  aspectRatio?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useGlassUi();
  return (
    <View style={[styles.frame, { borderColor: c.cardRim, aspectRatio }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: "100%", borderRadius: 22, borderCurve: "continuous", borderWidth: 1, overflow: "hidden" },
});
