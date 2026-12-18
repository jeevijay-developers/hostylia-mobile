/**
 * Liquid Glass buttons:
 * - `GlowButton`: full-width capsule. `variant="primary"` is a horizontal
 *   SVG gradient with a white top sheen and a soft glow (`tone="aqua"`:
 *   light cyan → sky, the sheet buttons; `tone="brand"`: blue → cyan, sign
 *   in), navy label, optional leading / trailing glyph, loading + disabled.
 *   `variant="danger-outline"` is the translucent Sign out button (red rim,
 *   red glow, red label). `trailingPlacement="edge"` pins the trailing glyph
 *   to the right edge with the label centred (the sign-in CTAs).
 * - `GlassLink`: a text link (cyan on dark, deep blue on light).
 */
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { haptics, type HapticKind } from "@/design/haptics";
import { useSvgId } from "@/design/LiquidGlass";
import type { GlyphComponent } from "@/design/glass/shared";
import { useGlassUi } from "@/theme/use-theme-colors";

const HEIGHT = { lg: 58, md: 48 } as const;
const GLYPH = 24;
const INSET = 24;

export type GlowButtonProps = {
  label: string;
  onPress: () => void;
  /** `primary` (gradient, default) or `danger-outline` (Sign out). */
  variant?: "primary" | "danger-outline";
  /** Primary gradient: `aqua` (sheets, default) or `brand` (sign in). */
  tone?: "aqua" | "brand";
  size?: "lg" | "md";
  /** Leading glyph (e.g. `LogOut` on Sign out). */
  icon?: GlyphComponent;
  /** Trailing glyph (e.g. `ArrowRight`). Replaced by the spinner while loading. */
  trailingIcon?: GlyphComponent;
  /** `inline` (default): glyph beside the label. `edge`: glyph at the right edge, label centred. */
  trailingPlacement?: "inline" | "edge";
  isLoading?: boolean;
  isDisabled?: boolean;
  /** Haptic on press. Default `impact`. */
  haptic?: HapticKind;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function GlowButton({
  label,
  onPress,
  variant = "primary",
  tone = "aqua",
  size = "lg",
  icon: Icon,
  trailingIcon: TrailingIcon,
  trailingPlacement = "inline",
  isLoading = false,
  isDisabled = false,
  haptic = "impact",
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: GlowButtonProps) {
  const c = useGlassUi();
  const id = useSvgId("glow");
  const height = HEIGHT[size];
  const isDanger = variant === "danger-outline";
  const inactive = isDisabled || isLoading;
  const ink = isDanger ? c.dangerInk : c.buttonInk;
  const from = tone === "brand" ? c.buttonBrandFrom : c.buttonAquaFrom;
  const to = tone === "brand" ? c.buttonBrandTo : c.buttonAquaTo;
  const glow = isDanger ? c.dangerGlow : tone === "brand" ? c.buttonBrandGlow : c.buttonAquaGlow;

  const surface: ViewStyle = isDanger
    ? { backgroundColor: c.dangerFill, borderWidth: 1.5, borderColor: c.dangerRim }
    : { backgroundColor: to, borderWidth: 1, borderColor: c.buttonSheen };
  const isEdge = trailingPlacement === "edge";
  const trailing = isLoading ? (
    <ActivityIndicator size="small" color={ink} />
  ) : TrailingIcon ? (
    <TrailingIcon size={GLYPH} color={ink} strokeWidth={2.2} />
  ) : null;

  return (
    <Pressable
      onPress={() => {
        haptics[haptic]();
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: isLoading }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        { minHeight: height, borderRadius: height / 2 },
        surface,
        !isDisabled && { boxShadow: `0px ${isDanger ? 0 : 8}px 22px ${glow}` },
        isEdge && styles.edgePadding,
        isDisabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {isDanger ? null : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={from} />
                <Stop offset="1" stopColor={to} />
              </LinearGradient>
              <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={c.buttonSheen} stopOpacity={0.9} />
                <Stop offset="0.5" stopColor={c.buttonSheen} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" rx={height / 2} fill={`url(#${id}f)`} />
            <Rect x="0" y="0" width="100%" height="100%" rx={height / 2} fill={`url(#${id}s)`} />
          </Svg>
        </View>
      )}
      {Icon ? <Icon size={GLYPH} color={ink} strokeWidth={2} /> : null}
      <Text
        style={[size === "lg" ? styles.labelLg : styles.labelMd, { color: ink }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
      {isEdge && trailing ? (
        <View pointerEvents="none" style={styles.edgeSlot}>
          {trailing}
        </View>
      ) : (
        trailing
      )}
    </Pressable>
  );
}

export type GlassLinkProps = {
  label: string;
  onPress: () => void;
  /** `button` (in-app action, default) or `link` (opens a page). */
  role?: "button" | "link";
  size?: "md" | "sm";
  accessibilityHint?: string;
  isDisabled?: boolean;
  style?: StyleProp<TextStyle>;
};

/** Text link ("Forgot password?", "Sign in with OTP", "Contact support"); 44pt via hit slop. */
export function GlassLink({ label, onPress, role = "button", size = "md", accessibilityHint, isDisabled = false, style }: GlassLinkProps) {
  const c = useGlassUi();
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled }}
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
      style={({ pressed }) => [pressed && styles.linkPressed, isDisabled && styles.disabled]}
    >
      <Text style={[size === "md" ? styles.linkMd : styles.linkSm, { color: c.linkInk }, style]} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: INSET,
    alignSelf: "stretch",
    borderCurve: "continuous",
  },
  /** Room for the edge glyph on both sides, so the label stays centred. */
  edgePadding: { paddingHorizontal: INSET + GLYPH + 12 },
  edgeSlot: { position: "absolute", right: INSET, top: 0, bottom: 0, justifyContent: "center" },
  pressed: { opacity: 0.92, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.5 },
  labelLg: { fontSize: 20, fontWeight: "700", letterSpacing: 0.1, flexShrink: 1 },
  labelMd: { fontSize: 17, fontWeight: "700", flexShrink: 1 },
  linkMd: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  linkSm: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  linkPressed: { opacity: 0.6 },
});
