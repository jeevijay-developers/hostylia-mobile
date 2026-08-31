import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { Button, Spinner } from "heroui-native";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { resolveAndGo } from "@/lib/auth-session";
import {
  DEV_HARDCODED_OTP,
  DEV_OTP_STUB_ENABLED,
  enterAppWithDevOtp,
  isDevHardcodedOtp,
} from "@/lib/dev-otp";
import { phoneLooksValid, toE164Phone } from "@/lib/phone";
import { supabase } from "@/lib/supabase";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

const RESEND_SECONDS = 30;
const OTP_LENGTH = 6;

function paramToString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function formatDisplayPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits}`;
  }
  return e164.startsWith("+") ? e164 : `+${digits}`;
}

export default function OtpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const params = useLocalSearchParams<{ phone?: string | string[] }>();
  const hiddenInputRef = useRef<TextInput>(null);
  const verifyingRef = useRef(false);

  const rawPhone = paramToString(params.phone);
  const phone = phoneLooksValid(rawPhone) ? toE164Phone(rawPhone) : rawPhone;

  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [focused, setFocused] = useState(false);

  const themed = useMemo(
    () =>
      StyleSheet.create({
        safe: { flex: 1, backgroundColor: colors.background },
        backText: { fontSize: 15, color: colors.mutedForeground, fontWeight: "500" },
        title: {
          fontSize: 28,
          fontWeight: "700",
          color: colors.foreground,
          letterSpacing: -0.4,
          marginBottom: 10,
          fontFamily: fontDisplay,
        },
        subtitle: {
          fontSize: 15,
          color: colors.mutedForeground,
          lineHeight: 22,
          marginBottom: 12,
        },
        phoneBold: { color: colors.foreground, fontWeight: "700" },
        hint: {
          fontSize: 13,
          color: colors.mutedForeground,
          marginBottom: 20,
          lineHeight: 18,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: 8,
          backgroundColor: colors.primarySoft,
          overflow: "hidden",
        },
        otpBox: {
          width: 48,
          height: 52,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          alignItems: "center",
          justifyContent: "center",
        },
        otpBoxActive: { borderColor: colors.accent, borderWidth: 2 },
        otpBoxInvalid: { borderColor: colors.destructive },
        otpDigit: {
          fontSize: 22,
          fontWeight: "700",
          color: colors.foreground,
        },
        resendMuted: { fontSize: 14, color: colors.mutedForeground },
        resendLink: { fontSize: 14, fontWeight: "600", color: colors.accent },
        changeText: { fontSize: 14, fontWeight: "500", color: colors.mutedForeground },
        errorBox: {
          marginTop: 14,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.destructive,
          backgroundColor: colors.destructiveSoft,
          paddingHorizontal: 12,
          paddingVertical: 10,
        },
        errorText: { fontSize: 13, color: colors.destructive, lineHeight: 18 },
      }),
    [colors],
  );

  useEffect(() => {
    if (!phoneLooksValid(phone)) {
      router.replace("/login" as Href);
    }
  }, [phone, router]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  async function onVerify(code = otp) {
    if (verifyingRef.current) return;
    if (code.trim().length < OTP_LENGTH) {
      setError(t("auth.otpIncomplete"));
      return;
    }
    verifyingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (isDevHardcodedOtp(code)) {
        await enterAppWithDevOtp(phone);
        await resolveAndGo(router);
        return;
      }

      if (DEV_OTP_STUB_ENABLED) {
        setError(t("auth.devOtpHint", { code: DEV_HARDCODED_OTP }));
        return;
      }

      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone,
        token: code.trim(),
        type: "sms",
      });
      if (verifyErr) {
        setError(verifyErr.message);
        return;
      }
      await resolveAndGo(router);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      verifyingRef.current = false;
      setBusy(false);
    }
  }

  async function onResend() {
    if (secondsLeft > 0) return;
    setBusy(true);
    setError(null);
    try {
      if (DEV_OTP_STUB_ENABLED) {
        setOtp("");
        setSecondsLeft(RESEND_SECONDS);
        return;
      }
      const { error: otpErr } = await supabase.auth.signInWithOtp({ phone });
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      setOtp("");
      setSecondsLeft(RESEND_SECONDS);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/login" as Href);
  }

  function onOtpChange(value: string) {
    const next = value.replace(/\D/g, "").slice(0, OTP_LENGTH);
    setOtp(next);
    if (error) setError(null);
    if (next.length === OTP_LENGTH) {
      void onVerify(next);
    }
  }

  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => otp[i] ?? "");
  const verifyDisabled = busy || otp.length < OTP_LENGTH;

  return (
    <SafeAreaView style={themed.safe} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("auth.backToHome")}
            onPress={goBack}
            hitSlop={8}
            style={styles.backRow}
          >
            <ChevronLeft size={20} color={colors.mutedForeground} strokeWidth={2} />
            <Text style={themed.backText}>{t("auth.backToHome")}</Text>
          </Pressable>

          <Text style={themed.title}>{t("auth.otpTitle")}</Text>

          <Text style={themed.subtitle}>
            {t("auth.otpSentPrefix")}
            <Text style={themed.phoneBold}>{formatDisplayPhone(phone)}</Text>
          </Text>

          {DEV_OTP_STUB_ENABLED ? (
            <Text style={themed.hint}>
              {t("auth.devOtpHint", { code: DEV_HARDCODED_OTP })}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="keyboardkey"
            accessibilityLabel={t("auth.otpLabel")}
            onPress={() => hiddenInputRef.current?.focus()}
            style={styles.otpWrap}
          >
            <View style={styles.otpRow} pointerEvents="none">
              {digits.map((digit, index) => {
                const isActive = focused && index === otp.length;
                return (
                  <View
                    key={index}
                    style={[
                      themed.otpBox,
                      isActive && themed.otpBoxActive,
                      Boolean(error) && themed.otpBoxInvalid,
                    ]}
                  >
                    <Text style={themed.otpDigit}>{digit}</Text>
                  </View>
                );
              })}
            </View>
            <TextInput
              ref={hiddenInputRef}
              value={otp}
              onChangeText={onOtpChange}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={OTP_LENGTH}
              caretHidden
              autoFocus
              editable={!busy}
              style={styles.hiddenInput}
              accessibilityLabel={t("auth.otpLabel")}
            />
          </Pressable>

          <View style={styles.resendWrap}>
            {secondsLeft > 0 ? (
              <Text style={themed.resendMuted}>
                {t("auth.resendIn", { seconds: secondsLeft })}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => void onResend()}
                disabled={busy}
                hitSlop={6}
              >
                <Text style={themed.resendLink}>{t("auth.resendOtp")}</Text>
              </Pressable>
            )}
          </View>

          <Button
            className="w-full rounded-full"
            variant="primary"
            onPress={() => void onVerify()}
            isDisabled={verifyDisabled}
          >
            {busy ? (
              <Spinner size="sm" color={colors.accentForeground} />
            ) : (
              <Button.Label>{t("auth.verifyOtp")}</Button.Label>
            )}
          </Button>

          {error ? (
            <View style={themed.errorBox} accessibilityRole="alert">
              <Text style={themed.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/login" as Href)}
            style={styles.changeWrap}
          >
            <Text style={themed.changeText}>{t("auth.changePhone")}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 40,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    paddingVertical: 4,
    marginBottom: 28,
  },
  otpWrap: {
    position: "relative",
    marginBottom: 12,
    height: 52,
  },
  otpRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  hiddenInput: {
    ...StyleSheet.absoluteFill,
    opacity: 0.02,
    color: "transparent",
  },
  resendWrap: { marginBottom: 28, alignSelf: "flex-start" },
  changeWrap: { marginTop: 32, alignItems: "center", paddingVertical: 8 },
});
