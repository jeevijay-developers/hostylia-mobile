/**
 * SegmentedControl (Android): Material 3 single-choice segmented buttons
 * (Jetpack Compose via `@expo/ui/jetpack-compose`), coloured from the
 * tokens: brand soft fill + brand text when selected, hairline borders.
 * Falls back to the JS control when the build has no @expo/ui native code.
 */
import { Host, SegmentedButton, SingleChoiceSegmentedButtonRow, Text } from "@expo/ui/jetpack-compose";
import { fillMaxWidth, weight } from "@expo/ui/jetpack-compose/modifiers";
import { requireOptionalNativeModule } from "expo";
import { View } from "react-native";

import { haptics } from "@/design/haptics";
import { useColorSchemeName, useCSSColor } from "@/theme/use-theme-colors";

import { JsSegmentedControl } from "./segmented/JsSegmentedControl";
import type { SegmentedControlProps } from "./segmented/types";

export type { SegmentOption, SegmentedControlProps } from "./segmented/types";

const hasExpoUI = requireOptionalNativeModule("ExpoUI") !== null;

export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const scheme = useColorSchemeName();
  const activeContainer = useCSSColor("toneBrandBg");
  const activeContent = useCSSColor("toneBrand");
  const inactiveContent = useCSSColor("foreground");
  const border = useCSSColor("border");
  if (!hasExpoUI) return <JsSegmentedControl {...props} />;

  const { options, value, onChange, isDisabled = false, accessibilityLabel, className } = props;
  const colors = {
    activeContainerColor: activeContainer,
    activeContentColor: activeContent,
    activeBorderColor: border,
    inactiveContainerColor: "transparent",
    inactiveContentColor: inactiveContent,
    inactiveBorderColor: border,
  };
  return (
    <View className={className} accessibilityLabel={accessibilityLabel}>
      <Host matchContents={{ vertical: true }} colorScheme={scheme} style={{ alignSelf: "stretch" }}>
        <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
          {options.map((option) => (
            <SegmentedButton
              key={option.value}
              selected={option.value === value}
              enabled={!isDisabled}
              colors={colors}
              modifiers={[weight(1)]}
              onClick={() => {
                if (option.value === value) return;
                haptics.selection();
                onChange(option.value);
              }}
            >
              <SegmentedButton.Label>
                <Text maxLines={1}>{option.label}</Text>
              </SegmentedButton.Label>
            </SegmentedButton>
          ))}
        </SingleChoiceSegmentedButtonRow>
      </Host>
    </View>
  );
}
