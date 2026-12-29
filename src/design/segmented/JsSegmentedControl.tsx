/**
 * JS segmented control: a pill track; the selected segment is a raised pill
 * that switches in place (no sliding thumb). Used on every platform, because
 * the native controls (UISegmentedControl, Material 3) animate the selection
 * and cannot be told not to. Each segment is a 44pt `tab` with selected state.
 */
import { Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { Text } from "@/design/Text";

import type { SegmentedControlProps } from "./types";

export function JsSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  isDisabled = false,
  accessibilityLabel,
  className,
}: SegmentedControlProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cx("flex-row rounded-full bg-default", isDisabled && "opacity-50", className)}
      style={{ padding: 2 }}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: isSelected, disabled: isDisabled }}
            disabled={isDisabled}
            onPress={() => {
              if (isSelected) return;
              haptics.selection();
              onChange(option.value);
            }}
            className={cx(
              "flex-1 items-center justify-center rounded-full border px-2",
              isSelected ? "border-border bg-card dark:bg-surface-tertiary" : "border-transparent",
            )}
            style={{ minHeight: 40 }}
            hitSlop={{ top: 2, bottom: 2 }}
          >
            <Text
              variant="subhead"
              className={cx(isSelected ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}
              numberOfLines={1}
              maxFontSizeMultiplier={1.6}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
