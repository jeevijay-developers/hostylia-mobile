/**
 * SegmentedControl (iOS): SwiftUI `Picker` with the segmented style, via
 * `@expo/ui/community/segmented-control` (a UISegmentedControl-compatible
 * API). Native look, Dynamic Type and VoiceOver come from the system.
 * Falls back to the JS control when the build has no @expo/ui native code.
 */
import SegmentedControlNative from "@expo/ui/community/segmented-control";
import { requireOptionalNativeModule } from "expo";
import { View } from "react-native";

import { haptics } from "@/design/haptics";
import { useColorSchemeName } from "@/theme/use-theme-colors";

import { JsSegmentedControl } from "./segmented/JsSegmentedControl";
import type { SegmentedControlProps } from "./segmented/types";

export type { SegmentOption, SegmentedControlProps } from "./segmented/types";

const hasExpoUI = requireOptionalNativeModule("ExpoUI") !== null;

export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const scheme = useColorSchemeName();
  if (!hasExpoUI) return <JsSegmentedControl {...props} />;

  const { options, value, onChange, isDisabled = false, accessibilityLabel, className } = props;
  const selectedIndex = Math.max(
    options.findIndex((o) => o.value === value),
    0,
  );
  return (
    <View className={className} accessibilityLabel={accessibilityLabel}>
      <SegmentedControlNative
        values={options.map((o) => o.label)}
        selectedIndex={selectedIndex}
        enabled={!isDisabled}
        appearance={scheme}
        onChange={(event) => {
          const next = options[event.nativeEvent.selectedSegmentIndex];
          if (!next || next.value === value) return;
          haptics.selection();
          onChange(next.value);
        }}
        style={{ alignSelf: "stretch" }}
      />
    </View>
  );
}
