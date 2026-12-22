/**
 * Compact search input for list toolbars (no visible label: the placeholder
 * and the accessibility label carry it). Built from the same heroui-native
 * field parts as `TextInputField`, so it follows the theme tokens.
 */
import { InputGroup, TextField } from "heroui-native";
import { Search, X } from "lucide-react-native";
import { Pressable } from "react-native";

import { useThemeColors } from "@/theme/use-theme-colors";

export function StudentSearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  clearLabel,
}: {
  value: string;
  onChangeText: (next: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  clearLabel: string;
}) {
  const colors = useThemeColors();
  return (
    <TextField>
      <InputGroup>
        <InputGroup.Prefix isDecorative>
          <Search size={18} color={colors.mutedForeground} strokeWidth={2} />
        </InputGroup.Prefix>
        <InputGroup.Input
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          accessibilityLabel={accessibilityLabel}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="never"
          style={{ minHeight: 44, fontSize: 13.6 }}
        />
        {value.length > 0 ? (
          <InputGroup.Suffix>
            <Pressable
              onPress={() => onChangeText("")}
              accessibilityRole="button"
              accessibilityLabel={clearLabel}
              hitSlop={10}
              className="h-11 w-11 items-center justify-center active:opacity-60"
            >
              <X size={18} color={colors.mutedForeground} strokeWidth={2} />
            </Pressable>
          </InputGroup.Suffix>
        ) : null}
      </InputGroup>
    </TextField>
  );
}
