/**
 * ChoiceChip: one option of a single-choice chip group (filters, priority,
 * quick durations, invoice year). Radio semantics: wrap the group in a View
 * with `accessibilityRole="radiogroup"` and an `accessibilityLabel`.
 *
 * - 44pt minimum height (MIN_TOUCH_TARGET), selection haptic on press.
 * - Selected = brand tone tint (`tone-brand`), never the solid primary fill,
 *   so every chip group in the app reads the same.
 * - `accessibilityLabel` overrides the spoken label when the visible one is
 *   abbreviated (e.g. "4h" → "Back after 4 hours").
 * - On the ambient glass ground it is a `GlassChoiceChip`.
 */
import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";

import { cx } from "@/design/cx";
import { GlassChoiceChip } from "@/design/glass/GlassChoiceChip";
import { haptics } from "@/design/haptics";
import { Text } from "@/design/Text";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { useOnGlass } from "@/theme/glass-ground";
import { useCSSColor } from "@/theme/use-theme-colors";

export interface ChoiceChipProps {
  label: string;
  isSelected: boolean;
  onPress: () => void;
  icon?: LucideIcon;
  isDisabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

export function ChoiceChip(props: ChoiceChipProps) {
  return useOnGlass() ? <GlassChoiceChip {...props} /> : <SolidChoiceChip {...props} />;
}

function SolidChoiceChip({
  label,
  isSelected,
  onPress,
  icon: Icon,
  isDisabled,
  accessibilityLabel,
  accessibilityHint,
}: ChoiceChipProps) {
  const brand = useCSSColor("primary");
  const muted = useCSSColor("mutedForeground");
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected, checked: isSelected, disabled: !!isDisabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      className={cx(
        "flex-row items-center justify-center gap-1.5 rounded-full border px-4 active:opacity-70",
        isSelected ? "border-tone-brand-border bg-tone-brand-bg" : "border-border bg-card",
        isDisabled && "opacity-40",
      )}
      style={{ minHeight: MIN_TOUCH_TARGET, borderCurve: "continuous" }}
    >
      {Icon ? <Icon size={16} color={isSelected ? brand : muted} strokeWidth={2} /> : null}
      <Text variant="subhead" className={cx("font-semibold", isSelected ? "text-tone-brand" : "text-foreground")}>
        {label}
      </Text>
    </Pressable>
  );
}
