/**
 * TonePill: a compact soft-tinted pill (tone fill + hairline + tone text)
 * that ALWAYS carries an icon, so meaning never rests on colour alone.
 *
 * Use it for categories, counts and states that are not a domain status
 * (e.g. "3 overdue", "Block A", "New"). For a domain status string
 * (`paid`, `pending`, `approved` …) use `StatusBadge`, which picks the tone,
 * icon and translated label for you.
 */
import type { LucideIcon } from "lucide-react-native";
import { View, type ViewProps } from "react-native";

import { cx } from "@/design/cx";
import { glassChipTone, useGlassChipColors } from "@/design/glass/tone";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useOnGlass } from "@/theme/glass-ground";
import { useToneColors } from "@/theme/use-theme-colors";

export type PillSize = "sm" | "md";

export type TonePillProps = Omit<ViewProps, "children"> & {
  tone: StatusTone;
  /** Already-translated text. */
  label: string;
  /** Override the tone's default icon (still required: colour + icon). */
  icon?: LucideIcon;
  size?: PillSize;
  className?: string;
};

const ICON_SIZE: Record<PillSize, number> = { sm: 12, md: 14 };

export function TonePill({
  tone,
  label,
  icon,
  size = "sm",
  className,
  accessibilityLabel,
  style,
  ...rest
}: TonePillProps) {
  const spec = toneSpecs[tone];
  const colors = useToneColors(tone);
  const isGlass = useOnGlass();
  const chip = useGlassChipColors(glassChipTone(tone));
  const Icon = icon ?? spec.icon;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      className={cx(
        "flex-row items-center self-start rounded-full border",
        size === "sm" ? "gap-1 px-2 py-0.5" : "gap-1.5 px-2.5 py-1",
        spec.className.bg,
        spec.className.border,
        className,
      )}
      style={isGlass ? [{ backgroundColor: chip.bg, borderColor: chip.rim }, style] : style}
      {...rest}
    >
      <Icon size={ICON_SIZE[size]} color={isGlass ? chip.fg : colors.fg} strokeWidth={2.25} />
      <Text
        variant={size === "sm" ? "caption1" : "footnote"}
        className={cx("font-semibold", spec.className.text)}
        style={isGlass ? { color: chip.fg } : undefined}
        numberOfLines={1}
        maxFontSizeMultiplier={1.6}
      >
        {label}
      </Text>
    </View>
  );
}
