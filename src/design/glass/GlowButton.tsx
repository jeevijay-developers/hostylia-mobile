/**
 * Flat buttons (no glass, gradient, sheen or glow):
 * - `GlowButton`: full-width capsule. `variant="primary"` is a solid fill
 *   (`tone="aqua"`: sky blue, the sheet buttons; `tone="brand"`: blue-cyan,
 *   sign in), navy label, optional leading / trailing glyph, loading +
 *   disabled. `variant="danger-outline"` is the Sign out button (red rim,
 *   red label). `trailingPlacement="edge"` pins the trailing glyph
 *   to the right edge with the label centred (the sign-in CTAs).
 * - `GlassLink`: a text link (cyan on dark, deep blue on light).
 */
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

import { haptics, type HapticKind } from "@/design/haptics";
import type { GlyphComponent } from "@/design/glass/shared";
import { useGlassUi } from "@/theme/use-theme-colors";

/** The solid fill of the primary (aqua) button. */
export function useAquaFill(): string {
  const c = useGlassUi();
  return midColor(c.buttonAquaFrom, c.buttonAquaTo);
}

/** Midpoint of two `#rrggbb` colours: the flat stand-in for the old two-stop gradient. */
function midColor(a: string, b: string): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mid = (i: number) =>
    Math.round((ch(a, i) + ch(b, i)) / 2)
      .toString(16)
      .padStart(2, "0");
  return `#${mid(0)}${mid(1)}${mid(2)}`;
}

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
  const height = HEIGHT[size];
  const isDanger = variant === "danger-outline";
  const inactive = isDisabled || isLoading;
  const ink = isDanger ? c.dangerInk : c.buttonInk;
  const from = tone === "brand" ? c.buttonBrandFrom : c.buttonAquaFrom;
  const to = tone === "brand" ? c.buttonBrandTo : c.buttonAquaTo;

  const surface: ViewStyle = isDanger
    ? { backgroundColor: c.dangerFill, borderWidth: 1.5, borderColor: c.dangerRim }
    : { backgroundColor: midColor(from, to) };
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
        isEdge && styles.edgePadding,
        isDisabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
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
  pressed: { opacity: 0.92 },
  disabled: { opacity: 0.5 },
  labelLg: { fontSize: 16, fontWeight: "700", letterSpacing: 0.1, flexShrink: 1 },
  labelMd: { fontSize: 13.6, fontWeight: "700", flexShrink: 1 },
  linkMd: { fontSize: 13.6, lineHeight: 17.6, fontWeight: "600" },
  linkSm: { fontSize: 12, lineHeight: 16, fontWeight: "600" },
  linkPressed: { opacity: 0.6 },
});
