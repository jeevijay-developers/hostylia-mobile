import { BlurView } from "expo-blur";
import { GlassView } from "heroui-native";
import {
  Platform,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { useUniwind } from "uniwind";

type LiquidGlassSurfaceProps = Omit<ViewProps, "style"> & {
  style?: ViewStyle;
  borderRadius?: number;
  className?: string;
};

/** Frosted pill/card surface — matches LiquidGlassToast styling. */
export function LiquidGlassSurface({
  children,
  style,
  borderRadius = 24,
  className,
  ...rest
}: LiquidGlassSurfaceProps) {
  const { theme } = useUniwind();
  const isDark = theme.includes("dark");
  const layerRadiusStyle = { borderRadius };

  return (
    <View
      {...rest}
      className={className}
      style={[
        {
          borderRadius,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: isDark
            ? "rgba(255,255,255,0.14)"
            : "rgba(255,255,255,0.55)",
        },
        style,
        // Always clip blur/glass to rounded corners (style prop cannot override).
        { borderRadius, overflow: "hidden" },
      ]}
    >
      {Platform.OS === "ios" ? (
        <GlassView
          intensity={90}
          tint={isDark ? "systemThinMaterialDark" : "systemThinMaterialLight"}
          forceFallbackColor={false}
          style={[StyleSheet.absoluteFill, layerRadiusStyle]}
        />
      ) : (
        <>
          <BlurView
            intensity={isDark ? 80 : 95}
            tint={isDark ? "dark" : "light"}
            style={[StyleSheet.absoluteFill, layerRadiusStyle]}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              layerRadiusStyle,
              {
                backgroundColor: isDark
                  ? "rgba(18, 24, 32, 0.35)"
                  : "rgba(255, 255, 255, 0.35)",
              },
            ]}
          />
        </>
      )}
      {children}
    </View>
  );
}
