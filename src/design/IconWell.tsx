/**
 * IconWell: a Lucide icon on a soft tone fill, the leading slot of settings
 * rows and inbox rows (iOS Settings style). Decorative: the row's text
 * carries the meaning, so it is hidden from screen readers.
 */
import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { cx } from "@/design/cx";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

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
  return (
    <View
      className={cx(
        "items-center justify-center",
        shape === "circle" ? "rounded-full" : "rounded-lg",
        toneSpecs[tone].className.bg,
      )}
      style={{ width: size, height: size, borderCurve: "continuous" }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon size={Math.round(size * 0.56)} color={colors.fg} strokeWidth={2} />
    </View>
  );
}
