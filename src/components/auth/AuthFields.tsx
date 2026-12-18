/**
 * Sign-in fields on `GlassTextField`:
 * - `PhoneField`: Indian mobile with the "+91" prefix and divider.
 * - `PasswordField`: secure entry with the 44pt show / hide toggle.
 * Both take a `fieldRef` for the keyboard scroll-to-field helper.
 */
import { Eye, EyeOff } from "lucide-react-native";
import type { Ref, RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { TextInput, View } from "react-native";

import { GlassFieldIconButton, GlassTextField } from "@/design";

type BaseFieldProps = {
  fieldRef?: RefObject<View | null>;
  inputRef?: Ref<TextInput>;
  value: string;
  onChangeText: (v: string) => void;
  onFocus?: () => void;
  onSubmitEditing?: () => void;
  isDisabled?: boolean;
  label: string;
  placeholder: string;
  testID?: string;
};

/** Country code shown before the mobile number (Indian mobiles only). */
const PHONE_PREFIX = "+91";

export function PhoneField(field: BaseFieldProps & { description?: string }) {
  const { t } = useTranslation();
  return (
    <GlassTextField
      {...field}
      prefix={PHONE_PREFIX}
      keyboardType="phone-pad"
      textContentType="telephoneNumber"
      autoComplete="tel"
      returnKeyType="go"
      accessibilityLabel={t("login.mobileA11y", { prefix: PHONE_PREFIX })}
    />
  );
}

export function PasswordField({
  show,
  onToggleShow,
  showLabel,
  hideLabel,
  ...field
}: BaseFieldProps & {
  show: boolean;
  onToggleShow: () => void;
  showLabel: string;
  hideLabel: string;
}) {
  return (
    <GlassTextField
      {...field}
      secureTextEntry={!show}
      autoComplete="current-password"
      textContentType="password"
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="go"
      trailing={
        <GlassFieldIconButton
          icon={show ? EyeOff : Eye}
          onPress={onToggleShow}
          accessibilityLabel={show ? hideLabel : showLabel}
        />
      }
    />
  );
}
