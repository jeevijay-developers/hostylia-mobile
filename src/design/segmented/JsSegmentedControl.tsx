/**
 * JS segmented control: a pill track with a sliding thumb (Reanimated).
 * Used on web and as the fallback when the @expo/ui native views are not in
 * the current build. Each segment is a 44pt `tab` with selected state.
 */
import { useState } from "react";
import { Pressable, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withSpring } from "react-native-reanimated";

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
  const [trackWidth, setTrackWidth] = useState(0);
  const reduceMotion = useReducedMotion();
  const count = Math.max(options.length, 1);
  const index = Math.max(
    options.findIndex((o) => o.value === value),
    0,
  );
  const segmentWidth = trackWidth > 0 ? (trackWidth - 4) / count : 0;

  const thumbStyle = useAnimatedStyle(() => {
    const x = segmentWidth * index;
    return {
      width: segmentWidth,
      transform: [
        { translateX: reduceMotion ? x : withSpring(x, { damping: 22, stiffness: 260, mass: 0.8 }) },
      ],
    };
  }, [segmentWidth, index, reduceMotion]);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width)}
      className={cx("flex-row rounded-full bg-default", isDisabled && "opacity-50", className)}
      style={{ padding: 2 }}
    >
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: "absolute", top: 2, bottom: 2, left: 2 }, thumbStyle]}
        >
          <View className="flex-1 rounded-full border border-border bg-card dark:bg-surface-tertiary" />
        </Animated.View>
      ) : null}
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
            className="flex-1 items-center justify-center px-2"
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
