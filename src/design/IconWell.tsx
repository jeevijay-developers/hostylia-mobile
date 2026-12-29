/**
 * IconWell: a Lucide icon on a soft tone fill, the leading slot of settings
 * rows and inbox rows (iOS Settings style). Decorative: the row's text
 * carries the meaning, so it is hidden from screen readers.
 */
import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { cx } from "@/design/cx";
import { useGlassToneGlyph } from "@/design/glass/tone";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useOnGlass } from "@/theme/glass-ground";
import { useGlassUi, useToneColors } from "@/theme/use-theme-colors";

export type IconWellProps = {
  icon: LucideIcon;
  tone?: StatusTone;
  /** Side in dp. Default 32 (settings rows); 40 for inbox rows. */
  size?: number;
  /** `rounded` (squircle, default) or `circle`. */
  shape?: "rounded" | "circle";
};

export function IconWell({ icon: Icon, tone = "brand", size = 32, shape = "rounded" }: IconWellProps) {
  const colors = useToneColors(tone);
  const isGlass = useOnGlass();
  const glass = useGlassUi();
  const glyph = useGlassToneGlyph(tone);
  return (
    <View
      className={cx(
        "items-center justify-center",
        shape === "circle" ? "rounded-full" : "rounded-lg",
        !isGlass && toneSpecs[tone].className.bg,
      )}
      style={[
        { width: size, height: size, borderCurve: "continuous" },
        isGlass && {
          backgroundColor: glyph.fill,
          borderWidth: 1,
          borderColor: glass.cardRim,
          borderRadius: shape === "circle" ? size / 2 : size * 0.3,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon size={Math.round(size * 0.56)} color={isGlass ? glyph.color : colors.fg} strokeWidth={2} />
    </View>
  );
}
