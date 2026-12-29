/**
 * TextInputField: label + input + helper/error, over HeroUI `TextField`
 * (field tokens, focus ring, invalid state) with what the app needs on top:
 *
 * - 48dp minimum height (HeroUI's input is 42dp on the 14px rem) and the
 *   label/input pair announced together.
 * - Works inside a `Sheet`: the gorhom keyboard handlers are wired in
 *   (no-ops outside a sheet), merged with the caller's onFocus/onBlur.
 * - Optional `leading` (e.g. the "+91" prefix) and `trailing` (e.g. the
 *   show-password button) slots through HeroUI `InputGroup`.
 * - `errorMessage` turns the field invalid and replaces the description.
 * - `fieldRef` points at the wrapper View, for keyboard scroll helpers.
 * - On the ambient glass ground it is a `GlassTextField`.
 */
import {
  Description,
  FieldError,
  Input,
  InputGroup,
  Label,
  TextField,
  useBottomSheetAwareHandlers,
} from "heroui-native";
import type { ReactNode, Ref } from "react";
import type { BlurEvent, FocusEvent, TextInput, TextInputProps } from "react-native";
import { View } from "react-native";

import { cx } from "@/design/cx";
import { GlassTextField } from "@/design/glass/GlassField";
import { useOnGlass } from "@/theme/glass-ground";

const MIN_FIELD_HEIGHT = 48;

export type TextInputFieldProps = Omit<TextInputProps, "style" | "editable"> & {
  label: string;
  description?: string;
  /** Translated error; makes the field invalid. */
  errorMessage?: string | null;
  isRequired?: boolean;
  isDisabled?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Multi-line text (grows to `minLines` rows). */
  minLines?: number;
  inputRef?: Ref<TextInput>;
  fieldRef?: Ref<View>;
  className?: string;
};

export function TextInputField({ className, ...props }: TextInputFieldProps) {
  if (!useOnGlass()) return <SolidTextInputField className={className} {...props} />;
  const field = <GlassTextField {...props} />;
  return className ? <View className={className}>{field}</View> : field;
}

function SolidTextInputField({
  label,
  description,
  errorMessage,
  isRequired = false,
  isDisabled = false,
  leading,
  trailing,
  minLines,
  inputRef,
  fieldRef,
  className,
  onFocus,
  onBlur,
  accessibilityLabel,
  ...inputProps
}: TextInputFieldProps) {
  const sheet = useBottomSheetAwareHandlers();
  const isInvalid = Boolean(errorMessage);
  const multiline = minLines !== undefined && minLines > 1;

  const handleFocus = (event: FocusEvent) => {
    sheet.onFocus(event);
    onFocus?.(event);
  };
  const handleBlur = (event: BlurEvent) => {
    sheet.onBlur(event);
    onBlur?.(event);
  };

  const shared = {
    ...inputProps,
    ref: inputRef,
    isInvalid,
    isDisabled,
    onFocus: handleFocus,
    onBlur: handleBlur,
    multiline,
    textAlignVertical: multiline ? ("top" as const) : undefined,
    accessibilityLabel: accessibilityLabel ?? label,
    accessibilityState: { disabled: isDisabled },
    style: {
      minHeight: multiline ? Math.max(MIN_FIELD_HEIGHT, (minLines ?? 1) * 22 + 24) : MIN_FIELD_HEIGHT,
      fontSize: 13.6,
      paddingVertical: multiline ? 12 : undefined,
    },
  };

  return (
    <View ref={fieldRef} className={cx("gap-1.5", className)}>
      <TextField isRequired={isRequired} isInvalid={isInvalid} isDisabled={isDisabled}>
        <Label>{label}</Label>
        {leading || trailing ? (
          <InputGroup isDisabled={isDisabled}>
            {leading ? <InputGroup.Prefix isDecorative>{leading}</InputGroup.Prefix> : null}
            <InputGroup.Input {...shared} />
            {trailing ? <InputGroup.Suffix>{trailing}</InputGroup.Suffix> : null}
          </InputGroup>
        ) : (
          <Input {...shared} />
        )}
        {isInvalid ? (
          <FieldError isInvalid>{errorMessage ?? ""}</FieldError>
        ) : description ? (
          <Description>{description}</Description>
        ) : null}
      </TextField>
    </View>
  );
}
