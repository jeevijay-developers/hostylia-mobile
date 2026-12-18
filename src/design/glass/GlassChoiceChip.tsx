/**
 * GlassChoiceChip: one option of a single-choice chip group on glass (quick
 * durations, filters). The glass counterpart of `ChoiceChip`, with the same
 * radio semantics: wrap the group in a View with
 * `accessibilityRole="radiogroup"` and an `accessibilityLabel`.
 *
 * Frosted field fill + rim when idle; info tint + focus rim when selected.
 * 44pt minimum height, selection haptic on press.
 */
import { Pressable, StyleSheet, Text } from "react-native";

import type { GlyphComponent } from "@/design/glass/shared";
import { haptics } from "@/design/haptics";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { useGlassUi } from "@/theme/use-theme-colors";

export type GlassChoiceChipProps = {
  label: string;
  isSelected: boolean;
  onPress: () => void;
  icon?: GlyphComponent;
  isDisabled?: boolean;
  /** Overrides the spoken label when the visible one is abbreviated. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export function GlassChoiceChip({
  label,
  isSelected,
  onPress,
  icon: Icon,
  isDisabled = false,
  accessibilityLabel,
  accessibilityHint,
}: GlassChoiceChipProps) {
  const c = useGlassUi();
  const ink = isSelected ? c.chipInfoInk : c.ink;
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected, checked: isSelected, disabled: isDisabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: isSelected ? c.chipInfoFill : c.fieldFill,
          borderColor: isSelected ? c.fieldRimFocus : c.fieldRim,
        },
        pressed && styles.pressed,
        isDisabled && styles.disabled,
      ]}
    >
      {Icon ? <Icon size={16} color={ink} strokeWidth={2} /> : null}
      <Text style={[styles.label, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderCurve: "continuous",
  },
  label: { fontSize: 15.5, fontWeight: "600" },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.4 },
});
