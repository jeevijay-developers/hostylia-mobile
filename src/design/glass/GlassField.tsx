/**
 * Liquid Glass form fields (login, request gate pass, new complaint):
 * - `GlassFieldLabel`: label row with an optional leading accent glyph and
 *   an "(optional)" suffix or a required " *" marker.
 * - `GlassFieldShell`: the frosted input container (fill, rim, radius 18,
 *   56dp), focus / invalid / disabled rims. Use it for custom fields.
 * - `GlassTextField`: label + shell + `TextInput`, with an optional text
 *   prefix ("+91" + divider), a trailing node (eye toggle), a multiline
 *   mode with a "count/max" counter, helper text and an error message.
 *   Works inside `Sheet` (gorhom keyboard handlers wired in).
 * - `GlassSelectField`: a picker button (optional leading glyph, value or
 *   placeholder, chevron-down / chevron-right) for dropdowns and pickers.
 * - `GlassFieldMessage`: the helper / error line under a field.
 * - `GlassFieldIconButton`: a 44pt icon button for a field's trailing slot
 *   (show / hide password, clear).
 */
import { useBottomSheetAwareHandlers } from "heroui-native";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { useState, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type BlurEvent,
  type FocusEvent,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import { haptics } from "@/design/haptics";
import type { GlyphComponent } from "@/design/glass/shared";
import { useGlassUi } from "@/theme/use-theme-colors";

const FIELD_HEIGHT = 56;
const FIELD_RADIUS = 18;
const LINE_HEIGHT = 23;
/** A multiline field grows with its text up to this many rows. */
const MULTILINE_MAX_LINES = 10;

// ─── Label + message ────────────────────────────────────────────────────────

export function GlassFieldLabel({
  label,
  icon: Icon,
  isOptional = false,
  isRequired = false,
  nativeID,
}: {
  label: string;
  /** Leading accent glyph (mockups 12 / 14). */
  icon?: GlyphComponent;
  isOptional?: boolean;
  /** Danger " *" after the label; spoken as "label, required". */
  isRequired?: boolean;
  nativeID?: string;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <View style={styles.labelRow}>
      {Icon ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon size={26} color={c.accentInk} strokeWidth={1.8} />
        </View>
      ) : null}
      <Text
        nativeID={nativeID}
        accessibilityLabel={isRequired ? t("design.glass.requiredA11y", { label }) : undefined}
        style={[styles.label, { color: Icon ? c.inkTertiary : c.ink }]}
        maxFontSizeMultiplier={1.4}
      >
        {label}
        {isRequired ? <Text style={{ color: c.dangerInk }}>{" *"}</Text> : null}
        {isOptional ? <Text style={{ color: c.inkSecondary, fontWeight: "400" }}>{` ${t("common.optional")}`}</Text> : null}
      </Text>
    </View>
  );
}

/** Helper (muted) or error (danger, announced) line under a field. */
export function GlassFieldMessage({ errorMessage, description }: { errorMessage?: string | null; description?: string }) {
  const c = useGlassUi();
  if (errorMessage) {
    return (
      <Text style={[styles.message, { color: c.dangerInk }]} accessibilityRole="alert" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4}>
        {errorMessage}
      </Text>
    );
  }
  if (!description) return null;
  return (
    <Text style={[styles.message, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
      {description}
    </Text>
  );
}

/** 44pt icon button for `GlassTextField`'s `trailing` slot (eye toggle, clear). */
export function GlassFieldIconButton({
  icon: Icon,
  onPress,
  accessibilityLabel,
}: {
  icon: GlyphComponent;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const c = useGlassUi();
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Icon size={24} color={c.ink} strokeWidth={1.8} />
    </Pressable>
  );
}

// ─── Shell ──────────────────────────────────────────────────────────────────

export type GlassFieldShellProps = {
  isFocused?: boolean;
  isInvalid?: boolean;
  isDisabled?: boolean;
  /** Column layout (multiline); default is a centred row. */
  isMultiline?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** The frosted input container shared by every glass field. */
export function GlassFieldShell({ isFocused, isInvalid, isDisabled, isMultiline, style, children }: GlassFieldShellProps) {
  const c = useGlassUi();
  const rim = isInvalid ? c.dangerRim : isFocused ? c.fieldRimFocus : c.fieldRim;
  return (
    <View
      style={[
        styles.shell,
        isMultiline ? styles.shellColumn : styles.shellRow,
        {
          backgroundColor: c.fieldFill,
          borderColor: rim,
          boxShadow: isFocused && !isInvalid ? `0px 0px 12px ${c.buttonAquaGlow}` : `0px 4px 12px ${c.cardShadow}`,
        },
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ─── Text field ─────────────────────────────────────────────────────────────

export type GlassTextFieldProps = Omit<TextInputProps, "style" | "editable" | "placeholderTextColor"> & {
  /** Visible label (also the input's spoken name). */
  label: string;
  labelIcon?: GlyphComponent;
  isOptional?: boolean;
  /** Mark the field as required (label marker + spoken "required"). */
  isRequired?: boolean;
  /** Hide the label row (the label is still spoken). */
  isLabelHidden?: boolean;
  /** Glyph / node before the input (single-line only; e.g. a search glyph). */
  leading?: ReactNode;
  /** Text before the input, with a divider ("+91"). */
  prefix?: string;
  /** Node after the input (show / hide password button). */
  trailing?: ReactNode;
  /** Multi-line text, at least this many rows tall. */
  minLines?: number;
  /** With `maxLength`: show "count/max" at the bottom-right. */
  showCount?: boolean;
  description?: string;
  errorMessage?: string | null;
  isDisabled?: boolean;
  inputRef?: Ref<TextInput>;
  /** Wrapper View (for keyboard scroll helpers). */
  fieldRef?: Ref<View>;
  style?: StyleProp<ViewStyle>;
};

export function GlassTextField({
  label,
  labelIcon,
  isOptional,
  isRequired = false,
  isLabelHidden = false,
  leading,
  prefix,
  trailing,
  minLines,
  showCount = false,
  description,
  errorMessage,
  isDisabled = false,
  inputRef,
  fieldRef,
  style,
  onFocus,
  onBlur,
  accessibilityLabel,
  maxLength,
  value,
  ...inputProps
}: GlassTextFieldProps) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const sheet = useBottomSheetAwareHandlers();
  const [isFocused, setFocused] = useState(false);
  const isMultiline = minLines !== undefined && minLines > 1;
  const isInvalid = Boolean(errorMessage);
  const count = value?.length ?? 0;

  const input = (
    <TextInput
      {...inputProps}
      ref={inputRef}
      value={value}
      maxLength={maxLength}
      editable={!isDisabled}
      multiline={isMultiline}
      textAlignVertical={isMultiline ? "top" : "center"}
      placeholderTextColor={c.fieldPlaceholder}
      selectionColor={c.accentInk}
      cursorColor={c.accentInk}
      accessibilityLabel={accessibilityLabel ?? (isRequired ? t("design.glass.requiredA11y", { label }) : label)}
      accessibilityState={{ disabled: isDisabled }}
      onFocus={(e: FocusEvent) => {
        setFocused(true);
        sheet.onFocus(e);
        onFocus?.(e);
      }}
      onBlur={(e: BlurEvent) => {
        setFocused(false);
        sheet.onBlur(e);
        onBlur?.(e);
      }}
      maxFontSizeMultiplier={1.5}
      style={[
        styles.input,
        { color: c.ink },
        // Grow with the text (the shell is auto-height), capped so long
        // descriptions scroll inside the field rather than the page.
        isMultiline && {
          flex: 0,
          flexGrow: 0,
          minHeight: minLines * LINE_HEIGHT,
          maxHeight: Math.max(minLines, MULTILINE_MAX_LINES) * LINE_HEIGHT,
          paddingTop: 0,
        },
      ]}
    />
  );

  return (
    <View ref={fieldRef} style={[styles.field, style]}>
      {isLabelHidden ? null : <GlassFieldLabel label={label} icon={labelIcon} isOptional={isOptional} isRequired={isRequired} />}
      <GlassFieldShell isFocused={isFocused} isInvalid={isInvalid} isDisabled={isDisabled} isMultiline={isMultiline}>
        {isMultiline ? (
          <>
            {input}
            {showCount && maxLength ? (
              <Text
                style={[styles.counter, { color: c.inkSecondary }]}
                accessibilityLabel={t("design.glass.charCountA11y", { used: count, max: maxLength })}
                maxFontSizeMultiplier={1.3}
              >
                {t("design.glass.charCount", { used: count, max: maxLength })}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            {leading}
            {prefix ? (
              <>
                <Text style={[styles.prefix, { color: c.ink }]} accessibilityElementsHidden importantForAccessibility="no" maxFontSizeMultiplier={1.4}>
                  {prefix}
                </Text>
                <View style={[styles.prefixDivider, { backgroundColor: c.fieldRim }]} />
              </>
            ) : null}
            {input}
            {trailing}
          </>
        )}
      </GlassFieldShell>
      <GlassFieldMessage errorMessage={errorMessage} description={description} />
    </View>
  );
}

// ─── Select / picker button ─────────────────────────────────────────────────

export type GlassSelectFieldProps = {
  /** Shown value; `placeholder` when empty. */
  value?: string | null;
  placeholder?: string;
  onPress: () => void;
  /** Optional label row above the button. */
  label?: string;
  labelIcon?: GlyphComponent;
  isOptional?: boolean;
  /** Mark the field as required (label marker + spoken "required"). */
  isRequired?: boolean;
  /** Leading glyph inside the button (calendar, clock, map pin). */
  icon?: GlyphComponent;
  /** `down` (dropdown, default), `right` (opens a picker / screen) or `none`. */
  chevron?: "down" | "right" | "none";
  errorMessage?: string | null;
  description?: string;
  /** Danger rim without a message (e.g. a paired picker whose field shows the error). */
  isInvalid?: boolean;
  isDisabled?: boolean;
  /** Tighter padding and glyphs, for two buttons side by side (date + time). */
  isCompact?: boolean;
  /** Spoken name; defaults to "label, value". */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function GlassSelectField({
  value,
  placeholder,
  onPress,
  label,
  labelIcon,
  isOptional,
  isRequired = false,
  icon: Icon,
  chevron = "down",
  errorMessage,
  description,
  isInvalid = false,
  isDisabled = false,
  isCompact = false,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: GlassSelectFieldProps) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const hasValue = !!value;
  const spokenLabel = label && isRequired ? t("design.glass.requiredA11y", { label }) : label;
  const Chevron = chevron === "right" ? ChevronRight : ChevronDown;
  const button = (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [spokenLabel, value || placeholder].filter(Boolean).join(", ")}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled }}
      testID={testID}
      style={({ pressed }) => [pressed && styles.pressed, label || errorMessage || description ? null : style]}
    >
      <GlassFieldShell
        isInvalid={isInvalid || !!errorMessage}
        isDisabled={isDisabled}
        style={isCompact ? styles.shellCompact : undefined}
      >
        {Icon ? <Icon size={isCompact ? 21 : 24} color={c.accentInk} strokeWidth={1.8} /> : null}
        <Text
          style={[
            styles.selectValue,
            isCompact && styles.selectValueCompact,
            { color: hasValue ? c.ink : c.fieldPlaceholder },
            hasValue && styles.selectValueSet,
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}
        >
          {value || placeholder}
        </Text>
        {chevron === "none" ? null : <Chevron size={isCompact ? 19 : 22} color={c.ink} strokeWidth={2} />}
      </GlassFieldShell>
    </Pressable>
  );
  if (!label && !errorMessage && !description) return button;
  return (
    <View style={[styles.field, style]}>
      {label ? <GlassFieldLabel label={label} icon={labelIcon} isOptional={isOptional} isRequired={isRequired} /> : null}
      {button}
      <GlassFieldMessage errorMessage={errorMessage} description={description} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 10 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 26 },
  label: { fontSize: 13.6, lineHeight: 17.6, fontWeight: "600", flexShrink: 1 },
  message: { fontSize: 11.2, lineHeight: 15.2, paddingHorizontal: 4 },
  shell: { borderRadius: FIELD_RADIUS, borderWidth: 1, borderCurve: "continuous", minHeight: FIELD_HEIGHT },
  shellRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18 },
  shellColumn: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12, gap: 4 },
  disabled: { opacity: 0.55 },
  input: { flex: 1, fontSize: 14.4, lineHeight: LINE_HEIGHT, paddingVertical: 0, paddingHorizontal: 0, minHeight: 44 },
  prefix: { fontSize: 14.4, fontWeight: "600" },
  prefixDivider: { width: 1, height: 28 },
  counter: { alignSelf: "flex-end", fontSize: 11.2, fontVariant: ["tabular-nums"] },
  selectValue: { flex: 1, fontSize: 14.4, lineHeight: LINE_HEIGHT },
  selectValueSet: { fontWeight: "600" },
  shellCompact: { paddingHorizontal: 13, gap: 8 },
  selectValueCompact: { fontSize: 13.2 },
  pressed: { opacity: 0.85 },
  iconButton: { width: 44, height: 44, marginRight: -10, alignItems: "center", justifyContent: "center" },
});
