import { Eye, EyeOff } from "lucide-react-native";
import type { ReactNode, RefObject } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { useThemedBrandLogo } from "@/theme/brand-logo";

/** Warm minimal canvas — no boxed card shells. */
export const AUTH_INK = "#111111";
export const AUTH_MUTED = "#787774";
export const AUTH_BORDER = "#EAEAEA";
export const AUTH_CANVAS = "#FBFBFA";
export const AUTH_SURFACE = "#FFFFFF";

export function GoogleMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
      <Path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.5-.4-3.5z"
      />
      <Path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z"
      />
      <Path
        fill="#4CAF50"
        d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.3 35.1 26.8 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <Path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-1.1 3.2-4.2 5.6-7.6 6.5l.1.1 6.3 5.3C32.5 41.3 44 36 44 24c0-1.3-.1-2.5-.4-3.5z"
      />
    </Svg>
  );
}

export function AuthScaffold({
  scrollRef,
  onScrollY,
  children,
}: {
  scrollRef: RefObject<ScrollView | null>;
  onScrollY: (y: number) => void;
  children: ReactNode;
}) {
  const { isDark } = useThemedBrandLogo();
  const canvas = isDark ? "#0B1220" : AUTH_CANVAS;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: canvas }}
      edges={["top", "left", "right"]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: 28,
            paddingVertical: 32,
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          onScroll={(e) => onScrollY(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthBrandHeader({
  title,
  compact,
}: {
  /** Optional heading under the lockup (e.g. Join Hostylia). Brand + tagline live in the logo. */
  title?: string;
  compact?: boolean;
}) {
  const { isDark, source } = useThemedBrandLogo();
  const height = compact ? 56 : 84;

  return (
    <View
      style={{
        alignItems: "center",
        marginBottom: compact ? 20 : 36,
        width: "100%",
      }}
    >
      <Image
        source={source}
        style={{ width: "100%", height }}
        resizeMode="contain"
        accessibilityLabel="Hostylia"
      />
      {title ? (
        <Text
          style={{
            marginTop: 16,
            fontSize: compact ? 20 : 24,
            fontWeight: "700",
            color: isDark ? "#F9FAFB" : AUTH_INK,
            letterSpacing: -0.4,
            textAlign: "center",
          }}
        >
          {title}
        </Text>
      ) : null}
    </View>
  );
}

export function FieldLabel({ children }: { children: string }) {
  return (
    <Text
      style={{
        fontSize: 12,
        fontWeight: "600",
        color: AUTH_MUTED,
        letterSpacing: 0.4,
        marginBottom: 8,
      }}
    >
      {children}
    </Text>
  );
}

export function AuthFieldShell({
  fieldRef,
  children,
}: {
  fieldRef?: RefObject<View | null>;
  children: ReactNode;
}) {
  return (
    <View
      ref={fieldRef}
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 52,
        borderRadius: 10,
        backgroundColor: AUTH_SURFACE,
        borderWidth: 1,
        borderColor: AUTH_BORDER,
        paddingHorizontal: 14,
      }}
    >
      {children}
    </View>
  );
}

export function PhoneField({
  fieldRef,
  value,
  onChangeText,
  onFocus,
  editable,
  accessibilityLabel,
  placeholder,
}: {
  fieldRef?: RefObject<View | null>;
  value: string;
  onChangeText: (v: string) => void;
  onFocus?: () => void;
  editable?: boolean;
  accessibilityLabel: string;
  placeholder: string;
}) {
  return (
    <AuthFieldShell fieldRef={fieldRef}>
      <Text style={{ fontSize: 15, fontWeight: "600", color: AUTH_INK }}>
        +91
      </Text>
      <View
        style={{
          width: 1,
          height: 20,
          backgroundColor: AUTH_BORDER,
          marginHorizontal: 12,
        }}
      />
      <TextInput
        style={{ flex: 1, fontSize: 16, color: AUTH_INK, paddingVertical: 0 }}
        keyboardType="phone-pad"
        placeholder={placeholder}
        placeholderTextColor="#C4C4C0"
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        onFocus={onFocus}
        accessibilityLabel={accessibilityLabel}
        testID="login-phone-input"
      />
    </AuthFieldShell>
  );
}

export function PasswordField({
  fieldRef,
  value,
  onChangeText,
  onFocus,
  show,
  onToggleShow,
  showLabel,
  hideLabel,
  placeholder,
  accessibilityLabel,
}: {
  fieldRef?: RefObject<View | null>;
  value: string;
  onChangeText: (v: string) => void;
  onFocus?: () => void;
  show: boolean;
  onToggleShow: () => void;
  showLabel: string;
  hideLabel: string;
  placeholder: string;
  accessibilityLabel: string;
}) {
  return (
    <AuthFieldShell fieldRef={fieldRef}>
      <TextInput
        style={{ flex: 1, fontSize: 16, color: AUTH_INK, paddingVertical: 0 }}
        secureTextEntry={!show}
        autoComplete="password"
        placeholder={placeholder}
        placeholderTextColor="#C4C4C0"
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        accessibilityLabel={accessibilityLabel}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={show ? hideLabel : showLabel}
        hitSlop={8}
        onPress={onToggleShow}
        style={{ paddingLeft: 8, paddingVertical: 8 }}
      >
        {show ? (
          <EyeOff size={20} color={AUTH_MUTED} strokeWidth={2} />
        ) : (
          <Eye size={20} color={AUTH_MUTED} strokeWidth={2} />
        )}
      </Pressable>
    </AuthFieldShell>
  );
}

export function NavyButton({
  label,
  onPress,
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const inactive = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="login-primary-cta"
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: pressed ? 0.88 : inactive ? 0.5 : 1,
      })}
    >
      {/* Inner View — NativeWind cssInterop drops backgroundColor on Pressable style fns */}
      <View
        style={{
          height: 54,
          borderRadius: 10,
          backgroundColor: "#0B1F3A",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text
            style={{
              color: "#FFFFFF",
              fontSize: 16,
              fontWeight: "700",
              letterSpacing: 0.2,
            }}
          >
            {label}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export function GoogleButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: pressed || disabled ? 0.85 : 1,
      })}
    >
      <View
        style={{
          height: 54,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: "#c7c4c4",
          backgroundColor: "#FFFFFF",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
        }}
      >
        <View style={{ width: 18, height: 18 }}>
          <GoogleMark />
        </View>
        <Text
          numberOfLines={1}
          style={{
            marginLeft: 10,
            fontSize: 15,
            fontWeight: "600",
            color: "#111111",
            includeFontPadding: false,
            textAlignVertical: "center",
            lineHeight: 20,
          }}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function OrDivider({ label }: { label: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        marginVertical: 24,
      }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: AUTH_BORDER }} />
      <Text
        style={{
          fontSize: 11,
          fontWeight: "600",
          color: AUTH_MUTED,
          letterSpacing: 1.1,
        }}
      >
        {label}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: AUTH_BORDER }} />
    </View>
  );
}

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View
      style={{
        marginTop: 14,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: "rgba(159,47,45,0.15)",
        backgroundColor: "#FDEBEC",
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <Text
        style={{ fontSize: 13, color: "#9F2F2D", lineHeight: 18 }}
        accessibilityRole="alert"
      >
        {message}
      </Text>
    </View>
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
      onPress={onPress}
      style={{ alignItems: "center", marginTop: 28, paddingVertical: 8 }}
    >
      <Text style={{ fontSize: 14, color: AUTH_MUTED, lineHeight: 20 }}>
        {prompt}{" "}
        <Text style={{ fontWeight: "700", color: AUTH_INK }}>{action}</Text>
      </Text>
    </Pressable>
  );
}
