/**
 * OtpCodeInput: the one-time code as a row of frosted digit boxes over one
 * hidden `TextInput` (so iOS / Android SMS autofill via `oneTimeCode` fills
 * the whole code). The active box gets the focus rim and glow; an invalid
 * code turns every rim red. The hidden input overlays the boxes, so it takes
 * every tap; screen readers reach that input only.
 */
import { useState, type RefObject } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { useGlassUi } from "@/theme/use-theme-colors";

export type OtpCodeInputProps = {
  value: string;
  onChangeText: (value: string) => void;
  length: number;
  isInvalid?: boolean;
  isDisabled?: boolean;
  inputRef: RefObject<TextInput | null>;
  /** The box row, for the keyboard scroll-to-field helper. */
  fieldRef?: RefObject<View | null>;
  onFocus?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
};

export function OtpCodeInput({
  value,
  onChangeText,
  length,
  isInvalid = false,
  isDisabled = false,
  inputRef,
  fieldRef,
  onFocus,
  accessibilityLabel,
  accessibilityHint,
}: OtpCodeInputProps) {
  const c = useGlassUi();
  const [isFocused, setFocused] = useState(false);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <View ref={fieldRef} style={styles.wrap}>
      <View
        style={styles.row}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {digits.map((digit, index) => {
          const isActive = isFocused && index === activeIndex;
          const rim = isInvalid ? c.dangerRim : isActive ? c.fieldRimFocus : c.fieldRim;
          return (
            <View
              key={index}
              style={[
                styles.box,
                {
                  backgroundColor: c.fieldFill,
                  borderColor: rim,
                  borderWidth: isInvalid || isActive ? 1.5 : 1,
                  boxShadow: isActive && !isInvalid ? `0px 0px 12px ${c.buttonAquaGlow}` : `0px 4px 12px ${c.cardShadow}`,
                },
              ]}
            >
              <Text style={[styles.digit, { color: c.ink }]} maxFontSizeMultiplier={1.2}>
                {digit}
              </Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={length}
        caretHidden
        autoFocus
        editable={!isDisabled}
        style={styles.hiddenInput}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative" },
  row: { flexDirection: "row", justifyContent: "center", gap: 8 },
  box: {
    flex: 1,
    maxWidth: 56,
    height: 60,
    borderRadius: 16,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  digit: { fontSize: 20.8, fontWeight: "700", fontVariant: ["tabular-nums"] },
  hiddenInput: { ...StyleSheet.absoluteFill, opacity: 0.02, color: "transparent" },
});
