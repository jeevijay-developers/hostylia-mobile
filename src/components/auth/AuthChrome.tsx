/**
 * Signed-out chrome (login, OTP): one scaffold and the phone / password
 * fields, built on the design primitives and semantic tokens so light,
 * dark and large text all work (Phase 1 reference screen).
 *
 * - `AuthScaffold`: safe-area ground + keyboard-avoiding scroll, content
 *   centred and capped at a readable width on tablets.
 * - `AuthBrandHeader`: the brand lockup (image, theme-aware) with an optional
 *   title and subtitle; shrinks while the keyboard is open.
 * - `PhoneField` / `PasswordField`: `TextInputField` with the "+91" prefix
 *   and the show/hide toggle (44pt, labelled).
 * - `AuthFooterLink`: "New here? Apply to a hostel".
 *
 * No glass here: the login card is content on a solid surface.
 */
import { Eye, EyeOff } from "lucide-react-native";
import type { ReactNode, RefObject } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Text } from "@/design/Text";
import { TextInputField } from "@/design/TextInputField";
import { useThemedBrandLogo } from "@/theme/brand-logo";
import { useCSSColor } from "@/theme/use-theme-colors";

/** Content column width cap (phones fill the width; tablets stay readable). */
const MAX_CONTENT_WIDTH = 460;

export function AuthScaffold({
  scrollRef,
  onScrollY,
  children,
}: {
  scrollRef?: RefObject<ScrollView | null>;
  onScrollY?: (y: number) => void;
  children: ReactNode;
}) {
  return (
    <SafeAreaView style={{ flex: 1 }} className="bg-background" edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: 20,
            paddingVertical: 24,
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          showsVerticalScrollIndicator={false}
          onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined}
          scrollEventThrottle={16}
        >
          <View style={{ width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center", gap: 20 }}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthBrandHeader({
  title,
  subtitle,
  compact = false,
}: {
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const { source, aspect } = useThemedBrandLogo();
  const height = compact ? 40 : 56;
  return (
    <View className="items-center gap-4">
      <Image
        source={source}
        style={{ height, width: Math.min(height * aspect, 240) }}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel="Hostylia"
      />
      {title ? (
        <View className="items-center gap-1.5 px-2">
          <Text variant={compact ? "title2" : "title1"} className="text-center tracking-tight">
            {title}
          </Text>
          {subtitle && !compact ? (
            <Text variant="callout" color="muted" className="text-center">
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function PhoneField({
  fieldRef,
  value,
  onChangeText,
  onFocus,
  onSubmitEditing,
  isDisabled,
  label,
  placeholder,
  errorMessage,
}: {
  fieldRef?: RefObject<View | null>;
  value: string;
  onChangeText: (v: string) => void;
  onFocus?: () => void;
  onSubmitEditing?: () => void;
  isDisabled?: boolean;
  label: string;
  placeholder: string;
  errorMessage?: string | null;
}) {
  return (
    <TextInputField
      fieldRef={fieldRef}
      label={label}
      value={value}
      onChangeText={onChangeText}
      onFocus={onFocus}
      onSubmitEditing={onSubmitEditing}
      isDisabled={isDisabled}
      errorMessage={errorMessage}
      placeholder={placeholder}
      keyboardType="phone-pad"
      textContentType="telephoneNumber"
      autoComplete="tel"
      returnKeyType="go"
      leading={
        <Text variant="body" className="pl-1 font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
          +91
        </Text>
      }
      accessibilityHint="+91"
      testID="login-phone-input"
    />
  );
}

export function PasswordField({
  fieldRef,
  value,
  onChangeText,
  onFocus,
  onSubmitEditing,
  show,
  onToggleShow,
  showLabel,
  hideLabel,
  label,
  placeholder,
  isDisabled,
}: {
  fieldRef?: RefObject<View | null>;
  value: string;
  onChangeText: (v: string) => void;
  onFocus?: () => void;
  onSubmitEditing?: () => void;
  show: boolean;
  onToggleShow: () => void;
  showLabel: string;
  hideLabel: string;
  label: string;
  placeholder: string;
  isDisabled?: boolean;
}) {
  const muted = useCSSColor("mutedForeground");
  return (
    <TextInputField
      fieldRef={fieldRef}
      label={label}
      value={value}
      onChangeText={onChangeText}
      onFocus={onFocus}
      onSubmitEditing={onSubmitEditing}
      isDisabled={isDisabled}
      placeholder={placeholder}
      secureTextEntry={!show}
      autoComplete="current-password"
      textContentType="password"
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="go"
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={show ? hideLabel : showLabel}
          onPress={onToggleShow}
          className="items-center justify-center active:opacity-60"
          style={{ width: 44, height: 44 }}
        >
          {show ? (
            <EyeOff size={20} color={muted} strokeWidth={2} />
          ) : (
            <Eye size={20} color={muted} strokeWidth={2} />
          )}
        </Pressable>
      }
    />
  );
}

export function AuthFooterLink({
  prompt,
  action,
  onPress,
}: {
  prompt: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${prompt} ${action}`}
      onPress={onPress}
      className="items-center justify-center self-center px-3 active:opacity-60"
      style={{ minHeight: 44 }}
    >
      <Text variant="subhead" color="muted" className="text-center">
        {prompt}{" "}
        <Text variant="subhead" color="primary" className="font-semibold">
          {action}
        </Text>
      </Text>
    </Pressable>
  );
}
