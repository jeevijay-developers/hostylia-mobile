/**
 * GlassCircleButton: a round navigation-layer glass button (back, close,
 * settings sliders, bell). Real Liquid Glass on iOS 26 (`GlassChrome`), the
 * frosted recipe elsewhere. Icon-only, so `accessibilityLabel` is required.
 * `hasDot` draws the unread / alert dot (bell).
 */
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { haptics } from "@/design/haptics";
import { GlassChrome } from "@/design/LiquidGlass";
import type { GlyphComponent } from "@/design/glass/shared";
import { useGlassUi } from "@/theme/use-theme-colors";

export type GlassCircleButtonProps = {
  icon: GlyphComponent;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** Diameter in dp. Default 46 (never below 44). */
  size?: number;
  /** Unread / alert dot at the top-right. */
  hasDot?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function GlassCircleButton({
  icon: Icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  size = 46,
  hasDot = false,
  style,
  testID,
}: GlassCircleButtonProps) {
  const c = useGlassUi();
  const d = Math.max(44, size);
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => [pressed && styles.pressed, style]}
    >
      <GlassChrome radius={d / 2} style={[styles.circle, { width: d, height: d }]} isInteractive>
        <Icon size={Math.round(d * 0.48)} color={c.ink} strokeWidth={1.9} />
        {hasDot ? (
          <View
            style={[
              styles.dot,
              { top: d * 0.18, right: d * 0.2, backgroundColor: c.alertDot, borderColor: c.groundTop },
            ]}
          />
        ) : null}
      </GlassChrome>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", width: 11, height: 11, borderRadius: 6, borderWidth: 1.5 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.97 }] },
});
