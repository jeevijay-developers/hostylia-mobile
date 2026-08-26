import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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

import { AuthError } from "@/components/auth/AuthChrome";
import { resolveAndGo } from "@/lib/auth-session";
import {
  DEV_HARDCODED_OTP,
  DEV_OTP_STUB_ENABLED,
  enterAppWithDevOtp,
  isDevHardcodedOtp,
} from "@/lib/dev-otp";
import { phoneLooksValid, toE164Phone } from "@/lib/phone";
import { supabase } from "@/lib/supabase";

const RESEND_SECONDS = 30;
const OTP_LENGTH = 6;
const OTP_ORANGE = "#FF6A00";
const OTP_LINK_BLUE = "#2F6FED";
const OTP_INK = "#111111";
const OTP_MUTED = "#8A8A86";
const OTP_BORDER = "#D8D8D4";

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
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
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
            <ChevronLeft size={20} color={OTP_MUTED} strokeWidth={2} />
            <Text style={styles.backText}>{t("auth.backToHome")}</Text>
          </Pressable>

          <Text style={styles.title}>{t("auth.otpTitle")}</Text>

          <Text style={styles.subtitle}>
            {t("auth.otpSentPrefix")}
            <Text style={styles.phoneBold}>{formatDisplayPhone(phone)}</Text>
          </Text>

          {DEV_OTP_STUB_ENABLED ? (
            <Text style={styles.hint}>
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
                      styles.otpBox,
                      isActive && styles.otpBoxActive,
                      Boolean(error) && styles.otpBoxInvalid,
                    ]}
                  >
                    <Text style={styles.otpDigit}>{digit}</Text>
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
              <Text style={styles.resendMuted}>
                {t("auth.resendIn", { seconds: secondsLeft })}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => void onResend()}
                disabled={busy}
                hitSlop={6}
              >
                <Text style={styles.resendLink}>{t("auth.resendOtp")}</Text>
              </Pressable>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("auth.verifyOtp")}
            disabled={verifyDisabled}
            onPress={() => void onVerify()}
            style={({ pressed }) => ({
              opacity: pressed ? 0.88 : verifyDisabled ? 0.5 : 1,
            })}
          >
            <View style={styles.verifyBtn}>
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.verifyLabel}>{t("auth.verifyOtp")}</Text>
              )}
            </View>
          </Pressable>

          <AuthError message={error} />

          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/login" as Href)}
            style={styles.changeWrap}
          >
            <Text style={styles.changeText}>{t("auth.changePhone")}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFFFFF" },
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
  backText: { fontSize: 15, color: OTP_MUTED, fontWeight: "500" },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: OTP_INK,
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 15,
    color: OTP_MUTED,
    lineHeight: 22,
    marginBottom: 12,
  },
  phoneBold: { color: OTP_INK, fontWeight: "700" },
  hint: {
    fontSize: 13,
    color: OTP_MUTED,
    marginBottom: 20,
    lineHeight: 18,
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
  otpBox: {
    width: 48,
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: OTP_BORDER,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  otpBoxActive: { borderColor: OTP_INK },
  otpBoxInvalid: { borderColor: "#DC2626" },
  otpDigit: {
    fontSize: 22,
    fontWeight: "700",
    color: OTP_INK,
  },
  hiddenInput: {
    ...StyleSheet.absoluteFill,
    opacity: 0.02,
    color: "transparent",
  },
  resendWrap: { marginBottom: 28, alignSelf: "flex-start" },
  resendMuted: { fontSize: 14, color: OTP_MUTED },
  resendLink: { fontSize: 14, fontWeight: "600", color: OTP_LINK_BLUE },
  verifyBtn: {
    height: 54,
    borderRadius: 999,
    backgroundColor: OTP_ORANGE,
    alignItems: "center",
    justifyContent: "center",
  },
  verifyLabel: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  changeWrap: { marginTop: 32, alignItems: "center", paddingVertical: 8 },
  changeText: { fontSize: 14, fontWeight: "500", color: OTP_MUTED },
});
